import { execFile, spawn } from "node:child_process";
import { closeSync, existsSync, openSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  AI_LOCAL_STUDIO,
  COURT_POINTS,
  DEFAULT_DOWNLOAD_HEIGHT,
  DEFAULT_SEGMENT_PARAMS,
  DOWNLOAD_HEIGHTS,
  JOB_KINDS,
  MIN_CALIBRATION_POINTS,
  isJobRunning,
  localJobQuery,
  parseTimecode,
  type CalibrationPoint,
  type CalibrationResult,
  type ChildJobSummary,
  type LiveScan,
  type LiveSegment,
  type SegmentParams,
  type ClipInfo,
  type JobDetail,
  type JobKind,
  type JobListItem,
  type JobStatus,
  type JobStep,
  type LocalJob,
  type SetupReport,
  type StepRun,
} from "@/lib/aiLocal";
import type { EventItem } from "@/lib/events";
import { parseDateParts } from "@/lib/format";
import { getPocAiPayload, pocAiEvent, rewriteDemoHrefs, type PocAiUiContract } from "@/lib/pocAiData";

/**
 * File-system side of the local AI studio. Every job is a folder `poc-ai/jobs/<id>/` (gitignored);
 * the Python runner (`poc-ai/scripts/job_runner.py`) writes status.json + log.txt there and this
 * module only reads them, so a running job survives a restart of `npm run dev`.
 * Nothing here touches MongoDB or R2.
 */

const ROOT = process.cwd();
const JOBS_DIR = path.join(ROOT, "poc-ai", "jobs");
const RUNNER = path.join(ROOT, "poc-ai", "scripts", "job_runner.py");
const CLIP_SCRIPT = path.join(ROOT, "poc-ai", "scripts", "download_match_clip.py");
const POSE_MODEL = path.join(ROOT, "poc-ai", "vendor", "yolov8n-pose.pt");
const BALL_MODEL = path.join(ROOT, "poc-ai", "vendor", "tracknetv3", "TrackNet_best.pt");
const ID_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;
const VIDEO_EXT = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
const MAX_MATCH_SEC = 2 * 60 * 60;
/** Official score as typed by the admin: "6-4" or "6-4, 3-6". */
const SCORE_RE = /^\d+\s*[-–]\s*\d+(\s*[,/]\s*\d+\s*[-–]\s*\d+)*$/;
const BUSY = "Masih ada proses yang berjalan di job ini.";

export class JobError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function pythonPath(): string {
  const custom = process.env.POC_PYTHON?.trim();
  if (custom) return custom;
  return process.platform === "win32"
    ? path.join(ROOT, "poc-ai", ".venv", "Scripts", "python.exe")
    : path.join(ROOT, "poc-ai", ".venv", "bin", "python");
}

function jobDir(id: string): string {
  if (!ID_RE.test(id)) throw new JobError("ID job tidak valid.", 404);
  return path.join(JOBS_DIR, id);
}

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

/** Atomic write; on Windows the rename is retried while the Python runner has the file open. */
async function writeJsonFile(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf-8");
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt >= 39 || (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY")) {
        await fs.rm(tmp, { force: true });
        throw err;
      }
      await new Promise((r) => setTimeout(r, 50 + 10 * attempt));
    }
  }
}

function isAlive(pid: number | null | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Reads status.json; a job whose process is gone without reporting is marked as failed. */
async function readStatus(dir: string): Promise<JobStatus | null> {
  const file = path.join(dir, "status.json");
  const status = await readJsonFile<JobStatus>(file);
  if (status && isJobRunning(status) && !isAlive(status.pid)) {
    // Give a freshly spawned process a moment before calling it dead.
    const since = Date.parse(status.updatedAt ?? status.startedAt ?? "") || 0;
    if (Date.now() - since > 15_000) {
      const failed: JobStatus = {
        ...status,
        state: "error",
        error: "Proses berhenti tanpa laporan (terminal/komputer ditutup atau kehabisan memori). Coba jalankan lagi.",
        finishedAt: new Date().toISOString(),
      };
      await writeJsonFile(file, failed).catch(() => {});
      return failed;
    }
  }
  return status;
}

async function readJob(id: string): Promise<LocalJob> {
  const job = await readJsonFile<LocalJob>(path.join(jobDir(id), "job.json"));
  if (!job) throw new JobError("Job tidak ditemukan.", 404);
  return job;
}

/** Refuses to change a job while its Python process runs. */
async function assertIdle(dir: string, message = BUSY): Promise<void> {
  if (isJobRunning(await readStatus(dir))) throw new JobError(message, 409);
}

/** Deletes the match jobs cut from a full live. */
async function removeMatchJobs(live: LocalJob | null): Promise<void> {
  for (const childId of live?.matchJobs ?? []) {
    if (ID_RE.test(childId)) await fs.rm(path.join(JOBS_DIR, childId), { recursive: true, force: true });
  }
}

export async function listJobs(): Promise<JobListItem[]> {
  let names: string[] = [];
  try {
    names = await fs.readdir(JOBS_DIR);
  } catch {
    return [];
  }
  const items = await Promise.all(
    names.filter((n) => ID_RE.test(n)).map(async (id): Promise<JobListItem | null> => {
      const dir = path.join(JOBS_DIR, id);
      const job = await readJsonFile<LocalJob>(path.join(dir, "job.json"));
      if (!job || job.parentId) return null; // match jobs cut from a live show under their live
      return {
        id: job.id,
        mode: job.mode ?? "match",
        title: job.title,
        createdAt: job.createdAt,
        venue: job.venue,
        court: job.court,
        date: job.date,
        status: await readStatus(dir),
        hasResult: existsSync(path.join(dir, "result.json")),
      };
    }),
  );
  return items.filter((x): x is JobListItem => x !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function tail(file: string, bytes = 12_000): Promise<string> {
  try {
    const handle = await fs.open(file, "r");
    try {
      const { size } = await handle.stat();
      const start = Math.max(0, size - bytes);
      const buf = Buffer.alloc(size - start);
      await handle.read(buf, 0, buf.length, start);
      const text = buf.toString("utf-8");
      return start > 0 ? text.slice(text.indexOf("\n") + 1) : text;
    } finally {
      await handle.close();
    }
  } catch {
    return "";
  }
}

export async function getJobDetail(id: string): Promise<JobDetail> {
  const dir = jobDir(id);
  const job = await readJob(id);
  const status = await readStatus(dir);
  const clipInfo = await readJsonFile<ClipInfo>(path.join(dir, "raw", "clip_info.json"));
  const calib = await readJsonFile<{
    mean_reprojection_error_m: number;
    max_reprojection_error_m: number;
    point_count: number;
    obs_bar_top_y: number;
    geometry: { far_crop: [number, number, number, number] };
  }>(path.join(dir, "calibration.json"));
  const calibration: CalibrationResult | null = calib
    ? {
        meanErrorM: calib.mean_reprojection_error_m,
        maxErrorM: calib.max_reprojection_error_m,
        pointCount: calib.point_count,
        farCrop: calib.geometry.far_crop,
        obsTopY: calib.obs_bar_top_y,
      }
    : null;
  const children: ChildJobSummary[] = await Promise.all(
    (job.matchJobs ?? []).map(async (childId) => {
      const childDir = path.join(JOBS_DIR, childId);
      const child = await readJsonFile<LocalJob>(path.join(childDir, "job.json"));
      return {
        id: childId,
        title: child?.title ?? childId,
        startSec: child?.startSec ?? 0,
        endSec: child?.endSec ?? 0,
        status: child ? await readStatus(childDir) : null,
        hasResult: existsSync(path.join(childDir, "result.json")),
      };
    }),
  );
  return {
    job,
    status,
    clipInfo,
    hasRefFrame: existsSync(path.join(dir, "raw", "frame.jpg")),
    calibration,
    hasResult: existsSync(path.join(dir, "result.json")),
    hasScan: existsSync(path.join(dir, "scan.json")),
    children,
    version: status?.finishedAt ?? status?.updatedAt ?? job.createdAt,
    runs: ((await readJsonFile<StepRun[]>(path.join(dir, "runs.json"))) ?? []).slice().reverse(),
    logTail: await tail(path.join(dir, "log.txt")),
  };
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Always 4 names (empty = unknown). */
function playerNames(v: unknown): string[] {
  const players = Array.isArray(v) ? v.slice(0, 4).map((p) => str(p, 40)) : [];
  while (players.length < 4) players.push("");
  return players;
}

export async function createJob(body: Record<string, unknown>): Promise<LocalJob> {
  const title = str(body.title, 120);
  if (!title) throw new JobError("Judul wajib diisi.");
  const kind = str(body.kind, 20) as JobKind;
  if (!JOB_KINDS.some((k) => k.value === kind)) throw new JobError("Jenis sesi tidak valid.");
  const date = str(body.date, 10) || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new JobError("Tanggal tidak valid.");

  let source: LocalJob["source"];
  if (body.sourceType === "file") {
    const filePath = str(body.filePath, 1000);
    if (!path.isAbsolute(filePath)) throw new JobError("Isi path file lengkap, misalnya D:\\Video\\match.mp4.");
    if (!VIDEO_EXT.test(filePath)) throw new JobError("File harus video (.mp4, .mov, .mkv, .webm, .avi, .m4v).");
    if (!existsSync(filePath)) throw new JobError("File video tidak ditemukan di komputer ini.");
    source = { type: "file", path: filePath };
  } else {
    const url = str(body.url, 500);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new JobError("URL video tidak valid.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new JobError("URL harus http(s).");
    source = { type: "youtube", url: parsed.toString() };
  }

  const mode = body.mode === "live" ? "live" : "match";
  let startSec = 0;
  let endSec = 0;
  if (mode === "match") {
    const s = parseTimecode(str(body.start, 20));
    const e = parseTimecode(str(body.end, 20));
    if (s === null || e === null) throw new JobError("Menit mulai/selesai tidak valid. Contoh: 29:50 atau 1:02:30.");
    if (e - s < 20) throw new JobError("Match minimal 20 detik (menit selesai harus setelah menit mulai).");
    if (e - s > MAX_MATCH_SEC) throw new JobError("Maksimal 2 jam per match.");
    startSec = s;
    endSec = e;
  }

  const players = playerNames(body.players);
  const officialScore = str(body.officialScore, 40);
  if (officialScore && !SCORE_RE.test(officialScore)) {
    throw new JobError("Format skor: 6-4 atau 6-4, 3-6.");
  }

  const id = `${slugify(title) || mode}-${Date.now().toString(36)}`;
  const job: LocalJob = {
    id,
    mode,
    createdAt: new Date().toISOString(),
    title,
    kind,
    date,
    venue: str(body.venue, 80),
    court: str(body.court, 40),
    source,
    startSec,
    endSec,
    maxHeight: DEFAULT_DOWNLOAD_HEIGHT,
    downloadMaxHeight: DEFAULT_DOWNLOAD_HEIGHT,
    players,
    officialScore: officialScore || null,
    calibration: null,
  };
  const dir = jobDir(id);
  await fs.mkdir(dir, { recursive: true });
  await writeJsonFile(path.join(dir, "job.json"), job);
  return job;
}

/** Outputs that become stale when a step reruns (a new clip invalidates the calibration, and so on). */
const STALE_AFTER: Record<JobStep, string[]> = {
  prepare: ["calibration.json", "calibration_preview.jpg", "tracks.json", "ball_track.json", "media", "result.json", "scan.json", "scan"],
  calibrate: ["tracks.json", "ball_track.json", "media", "result.json", "scan.json", "scan"],
  analyze: ["ball_track.json", "result.json"],
  scan: ["scan.json", "scan"],
  matches: [],
};

/** `resolution` (prepare): one of DOWNLOAD_HEIGHTS, the height to analyse at and, for YouTube, to download. */
export async function runStep(id: string, step: JobStep, options: { resolution?: unknown } = {}): Promise<void> {
  const dir = jobDir(id);
  const job = await readJob(id);
  await assertIdle(dir);
  if (step === "calibrate" && !existsSync(path.join(dir, "raw", "frame.jpg"))) {
    throw new JobError("Ambil video dulu sebelum kalibrasi.");
  }
  if (step === "calibrate" && (job.calibration?.points.length ?? 0) < MIN_CALIBRATION_POINTS) {
    throw new JobError(`Tandai minimal ${MIN_CALIBRATION_POINTS} titik lapangan dulu.`);
  }
  const isLive = job.mode === "live";
  if (step === "analyze" && isLive) throw new JobError("Live penuh diproses per match lewat langkah scan.");
  if ((step === "scan" || step === "matches") && !isLive) throw new JobError("Langkah ini hanya untuk live penuh.");
  if ((step === "analyze" || step === "scan") && !existsSync(path.join(dir, "calibration.json"))) {
    throw new JobError("Simpan kalibrasi dulu.");
  }
  if (step === "matches" && !(job.matchJobs?.length ?? 0)) throw new JobError("Pilih minimal 1 match dulu.");
  const py = pythonPath();
  if (!process.env.POC_PYTHON && !existsSync(py)) {
    throw new JobError("Python venv belum dipasang (poc-ai/.venv). Ikuti panduan setup di atas.", 412);
  }

  if (step === "prepare" && options.resolution !== undefined) {
    const height = Number(options.resolution);
    if (!DOWNLOAD_HEIGHTS.some((h) => h.value === height)) throw new JobError("Pilihan resolusi tidak valid.");
    const next: LocalJob = { ...job, maxHeight: height, ...(job.source.type === "youtube" ? { downloadMaxHeight: height } : {}) };
    if (next.maxHeight !== job.maxHeight || next.downloadMaxHeight !== job.downloadMaxHeight) {
      await writeJsonFile(path.join(dir, "job.json"), next);
    }
  }

  await Promise.all(STALE_AFTER[step].map((f) => fs.rm(path.join(dir, f), { recursive: true, force: true })));

  const now = new Date().toISOString();
  const queued: JobStatus = {
    step,
    state: "queued",
    phase: "Menyiapkan Python",
    progress: 0,
    pid: null,
    startedAt: now,
    updatedAt: now,
    finishedAt: null,
    error: null,
  };
  await writeJsonFile(path.join(dir, "status.json"), queued);

  // The runner's own stdout/stderr also go to log.txt, so a crash before it starts logging (e.g. a
  // missing package) is still visible in the studio. From here on only the runner writes status.json
  // (with its real pid); if it never does, readStatus marks the job failed after 15 s.
  const logFd = openSync(path.join(dir, "log.txt"), "a");
  try {
    const child = spawn(py, ["-u", RUNNER, step, "--job", dir], {
      cwd: ROOT,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });
    child.on("error", (err) => {
      void writeJsonFile(path.join(dir, "status.json"), {
        ...queued,
        state: "error",
        error: `Python tidak bisa dijalankan: ${err.message}`,
        finishedAt: new Date().toISOString(),
      } satisfies JobStatus);
    });
    child.unref();
  } finally {
    closeSync(logFd);
  }
}

export async function cancelJob(id: string): Promise<void> {
  const dir = jobDir(id);
  const status = await readStatus(dir);
  if (!status || !isJobRunning(status)) return;
  if (status.pid && isAlive(status.pid)) {
    if (process.platform === "win32") {
      // /T also ends the child scripts and ffmpeg started by the runner.
      await new Promise<void>((resolve) => execFile("taskkill", ["/PID", String(status.pid), "/T", "/F"], () => resolve()));
    } else {
      try {
        process.kill(-status.pid, "SIGTERM"); // detached = own process group
      } catch {
        try {
          process.kill(status.pid, "SIGTERM");
        } catch {
          /* already gone */
        }
      }
    }
  }
  await writeJsonFile(path.join(dir, "status.json"), {
    ...status,
    state: "cancelled",
    error: "Dibatalkan.",
    finishedAt: new Date().toISOString(),
  } satisfies JobStatus);
}

export async function deleteJob(id: string): Promise<void> {
  const dir = jobDir(id);
  await assertIdle(dir, "Batalkan prosesnya dulu sebelum menghapus.");
  // A full live takes its match jobs with it
  await removeMatchJobs(await readJsonFile<LocalJob>(path.join(dir, "job.json")));
  await fs.rm(dir, { recursive: true, force: true });
}

export async function getScan(id: string): Promise<LiveScan | null> {
  return readJsonFile<LiveScan>(path.join(jobDir(id), "scan.json"));
}

/** Absolute path of the full video a live job works on (downloaded VOD or the local file in place). */
function liveVideoPath(job: LocalJob): string {
  return job.source.type === "file" ? job.source.path : path.join(jobDir(job.id), "raw", "match.mp4");
}

function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/**
 * Saves the reviewed segments of a full live. With `process`, every included segment becomes a match
 * job (cut from the live video, calibration copied, since the camera doesn't move) and the `matches`
 * step runs them one after another.
 */
export async function saveSegments(id: string, body: Record<string, unknown>): Promise<void> {
  const dir = jobDir(id);
  const live = await readJob(id);
  if (live.mode !== "live") throw new JobError("Bukan job live penuh.");
  await assertIdle(dir);
  const clip = await readJsonFile<ClipInfo>(path.join(dir, "raw", "clip_info.json"));
  if (!clip) throw new JobError("Ambil video dulu.");
  const duration = clip.duration_sec;

  const rawSegments = Array.isArray(body.segments) ? (body.segments as Record<string, unknown>[]) : [];
  const segments: LiveSegment[] = rawSegments
    .slice(0, 60)
    .map((r, i) => {
      const startSec = num(r.startSec, 0, duration, 0);
      const endSec = num(r.endSec, 0, duration, 0);
      const score = str(r.officialScore, 40);
      return {
        id: str(r.id, 40) || `s${i + 1}`,
        startSec: Math.round(startSec),
        endSec: Math.round(endSec),
        include: r.include !== false,
        players: playerNames(r.players),
        officialScore: score && SCORE_RE.test(score) ? score : null,
      };
    })
    .filter((sg) => sg.endSec - sg.startSec >= 20 && sg.endSec - sg.startSec <= MAX_MATCH_SEC)
    .sort((a, b) => a.startSec - b.startSec);

  const p = (body.params ?? {}) as Record<string, unknown>;
  const d = DEFAULT_SEGMENT_PARAMS;
  const segmentParams: SegmentParams = {
    minPlayers: num(p.minPlayers, 2, 4, d.minPlayers),
    smoothSec: num(p.smoothSec, 0, 300, d.smoothSec),
    mergeGapSec: num(p.mergeGapSec, 0, 900, d.mergeGapSec),
    emptyBreakSec: num(p.emptyBreakSec, 0, 300, d.emptyBreakSec),
    minMatchSec: num(p.minMatchSec, 20, 3600, d.minMatchSec),
    padSec: num(p.padSec, 0, 60, d.padSec),
  };

  if (!body.process) {
    await writeJsonFile(path.join(dir, "job.json"), { ...live, segments, segmentParams } satisfies LocalJob);
    return;
  }

  const included = segments.filter((sg) => sg.include);
  if (!included.length) throw new JobError("Centang minimal 1 match untuk diproses.");
  if (!live.calibration) throw new JobError("Simpan kalibrasi dulu.");
  for (const childId of live.matchJobs ?? []) {
    await assertIdle(path.join(JOBS_DIR, childId), "Masih ada match yang sedang diproses.");
  }
  // Fresh match jobs every time: drop the ones from an earlier cut
  await removeMatchJobs(live);

  const video = liveVideoPath(live);
  const matchJobs: string[] = [];
  for (const [i, sg] of segments.entries()) {
    if (!sg.include) continue;
    const label = `M${i + 1}`;
    const childId = `${live.id}-${label.toLowerCase()}`;
    const child: LocalJob = {
      id: childId,
      mode: "match",
      parentId: live.id,
      createdAt: new Date().toISOString(),
      title: `${live.title} · ${label}`,
      kind: live.kind,
      date: live.date,
      venue: live.venue,
      court: live.court,
      source: { type: "file", path: video },
      startSec: sg.startSec,
      endSec: sg.endSec,
      maxHeight: live.maxHeight,
      players: sg.players,
      officialScore: sg.officialScore,
      calibration: live.calibration,
    };
    await fs.mkdir(path.join(JOBS_DIR, childId), { recursive: true });
    await writeJsonFile(path.join(JOBS_DIR, childId, "job.json"), child);
    sg.jobId = childId;
    matchJobs.push(childId);
  }
  await writeJsonFile(path.join(dir, "job.json"), { ...live, segments, segmentParams, matchJobs } satisfies LocalJob);
  await runStep(id, "matches");
}

/**
 * Takes the calibration frame (raw/frame.jpg) again at `sec` of the job's video, for when the default
 * time lands on a title card or replay. Saved calibration points stay: the camera doesn't move.
 */
export async function setRefFrame(id: string, sec: unknown): Promise<void> {
  const dir = jobDir(id);
  await assertIdle(dir);
  const info = await readJsonFile<ClipInfo>(path.join(dir, "raw", "clip_info.json"));
  if (!info) throw new JobError("Ambil video dulu.");
  const at = Number(sec);
  if (!Number.isFinite(at) || at < 0 || at > info.duration_sec) throw new JobError("Detik frame di luar durasi video.");
  await new Promise<void>((resolve, reject) =>
    execFile(
      pythonPath(),
      ["-u", CLIP_SCRIPT, "--job", dir, "--ref-frame", at.toFixed(2)],
      { cwd: ROOT, timeout: 120_000, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8" } },
      (err, _stdout, stderr) =>
        err ? reject(new JobError(`Frame tidak bisa diambil: ${String(stderr || err.message).trim().slice(-300)}`, 500)) : resolve(),
    ),
  );
}

/** Stores the clicked court points (meters always taken from COURT_POINTS, never from the browser). */
export async function saveCalibration(id: string, body: Record<string, unknown>): Promise<void> {
  const dir = jobDir(id);
  const job = await readJob(id);
  await assertIdle(dir);
  const clip = await readJsonFile<ClipInfo>(path.join(dir, "raw", "clip_info.json"));
  if (!clip) throw new JobError("Ambil video dulu sebelum kalibrasi.");

  const raw = Array.isArray(body.points) ? body.points : [];
  const points: CalibrationPoint[] = [];
  for (const item of raw as { key?: unknown; px?: unknown }[]) {
    const ref = COURT_POINTS.find((p) => p.key === item?.key);
    const px = Array.isArray(item?.px) ? item.px.map(Number) : [];
    if (!ref || px.length !== 2 || px.some((v) => !Number.isFinite(v))) continue;
    if (points.some((p) => p.key === ref.key)) continue;
    const [u, v] = px;
    if (u < 0 || v < 0 || u > clip.width || v > clip.height) continue;
    points.push({ key: ref.key, m: ref.m, px: [Math.round(u * 10) / 10, Math.round(v * 10) / 10] });
  }
  if (points.length < MIN_CALIBRATION_POINTS) {
    throw new JobError(`Tandai minimal ${MIN_CALIBRATION_POINTS} titik lapangan.`);
  }
  const obs = Number(body.obsBarTopY);
  const obsBarTopY = Number.isFinite(obs) && obs > clip.height * 0.4 && obs < clip.height ? Math.round(obs) : null;

  await writeJsonFile(path.join(dir, "job.json"), { ...job, calibration: { points, obsBarTopY } } satisfies LocalJob);
}

const MEDIA_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

/**
 * Absolute path of a job file the media route may serve, or null (outside the job / wrong type).
 * `video` = the job's full video: for a live from a local file that file itself (not copied).
 */
export async function resolveJobMedia(id: string, parts: string[]): Promise<{ file: string; type: string } | null> {
  let dir: string;
  try {
    dir = jobDir(id);
  } catch {
    return null;
  }
  if (parts.length === 1 && parts[0] === "video") {
    const job = await readJsonFile<LocalJob>(path.join(dir, "job.json"));
    if (!job) return null;
    const file = job.mode === "live" ? liveVideoPath(job) : path.join(dir, "raw", "match.mp4");
    const type = MEDIA_TYPES[path.extname(file).toLowerCase()] ?? "video/mp4";
    return existsSync(file) ? { file, type } : null;
  }
  const file = path.resolve(dir, ...parts);
  if (!file.startsWith(dir + path.sep)) return null;
  const type = MEDIA_TYPES[path.extname(file).toLowerCase()];
  return type && existsSync(file) ? { file, type } : null;
}

/** Result of a finished job in the same shape as the PoC payload, with media served by the media route. */
export async function getLocalJobPayload(
  id: string,
): Promise<{ contract: PocAiUiContract; event: EventItem; warnings: string[] } | null> {
  let dir: string;
  try {
    dir = jobDir(id);
  } catch {
    return null;
  }
  const job = await readJsonFile<LocalJob>(path.join(dir, "job.json"));
  const result = await readJsonFile<{ uiContract: Omit<PocAiUiContract, "source">; quality?: { warnings?: string[] } }>(
    path.join(dir, "result.json"),
  );
  if (!job || !result?.uiContract) return null;

  const mediaBase = `/api/ai-local/jobs/${encodeURIComponent(id)}/`;
  const withMedia = JSON.parse(JSON.stringify(result.uiContract), (_k, v) =>
    typeof v === "string" && v.startsWith("media/") ? mediaBase + v : v,
  ) as Omit<PocAiUiContract, "source">;

  return {
    contract: { source: "local-json", ...rewriteDemoHrefs(withMedia, localJobQuery(id)) },
    event: buildJobEvent(job),
    warnings: result.quality?.warnings ?? [],
  };
}

export type DemoAiData = {
  source: "sample" | "poc" | "job";
  /** Null for "sample": the page uses its own demo fixtures. */
  contract: PocAiUiContract | null;
  /** Event card for /ai-demo (PoC or local job). */
  event: EventItem | null;
  pocAvailable: boolean;
  jobId?: string;
  jobTitle?: string;
  /** Data-quality warnings of a local job result (e.g. unreliable ball tracking). */
  jobWarnings?: string[];
};

/**
 * What an /ai-demo page shows for `?source=…`: the design sample, the shared PoC (`poc`), or a
 * local studio result (`job&job=<id>`, dev only). Falls back to the sample when the data is missing.
 */
export async function resolveDemoAi(source: string | undefined, jobId: string | undefined): Promise<DemoAiData> {
  const poc = await getPocAiPayload();
  const pocAvailable = poc !== null;
  if (source === "job" && jobId && AI_LOCAL_STUDIO) {
    const local = await getLocalJobPayload(jobId);
    if (local) {
      return {
        source: "job",
        contract: local.contract,
        event: local.event,
        pocAvailable,
        jobId,
        jobTitle: local.event.title,
        jobWarnings: local.warnings,
      };
    }
  }
  if (source === "poc" && poc) return { source: "poc", contract: poc, event: pocAiEvent, pocAvailable };
  return { source: "sample", contract: null, event: null, pocAvailable };
}

function buildJobEvent(job: LocalJob): EventItem {
  const placeParts = [job.venue, job.court].filter(Boolean);
  return {
    ...pocAiEvent,
    id: job.id,
    slug: job.id,
    ...parseDateParts(job.date),
    type: job.kind === "kelas" ? pocAiEvent.type : job.kind === "mabar" ? "mabar" : "kompetisi",
    title: job.title,
    subtitle: "Hasil AI lokal (belum dipublikasikan)",
    venue: job.venue || pocAiEvent.venue,
    court: job.court || pocAiEvent.court,
    venueFormatted: placeParts.join(" · ") || pocAiEvent.venueFormatted,
    aboutText: "Analisis Basecamp AI yang dijalankan di komputer lokal dari studio admin /admin/ai. Data ini belum disimpan ke database.",
  };
}

let setupCache: { at: number; report: SetupReport } | null = null;

/** Python, packages, GPU and Gemini key check (cached for a minute; importing torch takes a few seconds). */
export async function checkSetup(force = false): Promise<SetupReport> {
  if (!force && setupCache && Date.now() - setupCache.at < 60_000) return setupCache.report;
  const py = pythonPath();
  const pythonFound = Boolean(process.env.POC_PYTHON) || existsSync(py);
  const envText = await Promise.all(
    [".env.local", ".env"].map((f) => fs.readFile(path.join(ROOT, f), "utf-8").catch(() => "")),
  );
  const geminiKey =
    Boolean(process.env.GEMINI_API_KEY) || envText.some((t) => /^GEMINI_API_KEY=\S+/m.test(t));

  let packagesOk: boolean | null = null;
  let packagesError: string | null = null;
  let torchVersion: string | null = null;
  let gpu: string | null = null;
  if (pythonFound) {
    const probe = [
      "import json, torch, cv2, ultralytics, yt_dlp, imageio_ffmpeg, pydantic",
      "gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None",
      "print(json.dumps({'torch': torch.__version__, 'gpu': gpu}))",
    ].join("\n");
    const out = await new Promise<{ ok: boolean; stdout: string; stderr: string }>((resolve) => {
      execFile(py, ["-c", probe], { cwd: ROOT, timeout: 90_000, windowsHide: true }, (err, stdout, stderr) =>
        resolve({ ok: !err, stdout: String(stdout), stderr: String(stderr || err?.message || "") }),
      );
    });
    if (out.ok) {
      try {
        const info = JSON.parse(out.stdout.trim().split("\n").pop() ?? "{}") as { torch?: string; gpu?: string | null };
        packagesOk = true;
        torchVersion = info.torch ?? null;
        gpu = info.gpu ?? null;
      } catch {
        packagesOk = false;
        packagesError = out.stdout.slice(-400);
      }
    } else {
      packagesOk = false;
      const missing = out.stderr.match(/No module named '([^']+)'/);
      packagesError = missing ? `Paket Python belum terpasang: ${missing[1]}` : out.stderr.trim().slice(-400);
    }
  }

  const report: SetupReport = {
    pythonPath: py,
    pythonFound,
    packagesOk,
    packagesError,
    torchVersion,
    gpu,
    poseModel: existsSync(POSE_MODEL),
    ballModel: existsSync(BALL_MODEL),
    geminiKey,
    platform: process.platform,
  };
  setupCache = { at: Date.now(), report };
  return report;
}
