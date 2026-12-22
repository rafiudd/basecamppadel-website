/**
 * Local Basecamp AI studio (/admin/ai): runs the Python pipeline in poc-ai/ on this machine.
 * Types and constants shared by the API routes and the browser; the file system side lives in
 * src/lib/server/aiLocalJobs.ts.
 *
 * Only on `npm run dev` (and only for admins): the routes spawn Python processes, which must never
 * be reachable on a deployed site (and Vercel has no Python/GPU for it anyway).
 */
export const AI_LOCAL_STUDIO = process.env.NODE_ENV === "development";

/**
 * "match": one match (start/end minutes known). "live": a full live recording that is scanned for
 * matches; each match it finds becomes its own "match" job (`parentId` = the live job).
 */
export type JobMode = "match" | "live";
export type JobStep = "prepare" | "calibrate" | "analyze" | "scan" | "matches";
export type JobState = "queued" | "running" | "done" | "error" | "cancelled";
export type JobKind = "mabar" | "kompetisi" | "liga" | "kelas";

export const JOB_KINDS: { value: JobKind; label: string }[] = [
  { value: "mabar", label: "Mabar" },
  { value: "kompetisi", label: "Kompetisi" },
  { value: "liga", label: "Liga" },
  { value: "kelas", label: "Kelas" },
];

/**
 * Court reference points in meters: x 0..10 left→right as seen on screen, y 0 = baseline FAR from the
 * camera, 20 = baseline behind the camera. Service lines sit 6.95 m from the net (3.05 m from a baseline).
 */
export const COURT_POINTS: { key: string; label: string; m: [number, number] }[] = [
  { key: "far-left", label: "Baseline jauh · sudut kiri", m: [0, 0] },
  { key: "far-right", label: "Baseline jauh · sudut kanan", m: [10, 0] },
  { key: "far-svc-left", label: "Garis servis jauh · kiri", m: [0, 3.05] },
  { key: "far-svc-center", label: "Garis servis jauh · tengah (T)", m: [5, 3.05] },
  { key: "far-svc-right", label: "Garis servis jauh · kanan", m: [10, 3.05] },
  { key: "net-left", label: "Net · ujung kiri (di lantai)", m: [0, 10] },
  { key: "net-center", label: "Net · tengah (di lantai)", m: [5, 10] },
  { key: "net-right", label: "Net · ujung kanan (di lantai)", m: [10, 10] },
  { key: "near-svc-left", label: "Garis servis dekat · kiri", m: [0, 16.95] },
  { key: "near-svc-center", label: "Garis servis dekat · tengah (T)", m: [5, 16.95] },
  { key: "near-svc-right", label: "Garis servis dekat · kanan", m: [10, 16.95] },
  { key: "near-left", label: "Baseline dekat · sudut kiri", m: [0, 20] },
  { key: "near-right", label: "Baseline dekat · sudut kanan", m: [10, 20] },
];

export const MIN_CALIBRATION_POINTS = 4;
export const RECOMMENDED_CALIBRATION_POINTS = 6;

export type CalibrationPoint = { key: string; m: [number, number]; px: [number, number] };

/** One match found in (or added to) a full live. */
export type LiveSegment = {
  id: string;
  startSec: number;
  endSec: number;
  /** Process this one when "Proses match terpilih" is pressed. */
  include: boolean;
  players: string[];
  officialScore: string | null;
  /** Match job created from this segment, once processed. */
  jobId?: string;
};

export type SegmentParams = {
  /** Players that must be seen on court (of 4) for a moment to count as play. */
  minPlayers: number;
  /** Smoothing window: brief detection drop-outs shorter than ~half of this are ignored. */
  smoothSec: number;
  /** Pauses up to this long stay inside one match (changeovers, set breaks). */
  mergeGapSec: number;
  /**
   * ...unless the court stood (almost) empty for this long inside the pause: then it is a break
   * between matches. Changeovers keep players in view; a new line-up walking on doesn't. 0 = off.
   */
  emptyBreakSec: number;
  /** Shorter active stretches are warm-ups or rallies between matches, not a match. */
  minMatchSec: number;
  padSec: number;
};

export const DEFAULT_SEGMENT_PARAMS: SegmentParams = {
  minPlayers: 3,
  smoothSec: 30,
  mergeGapSec: 90,
  emptyBreakSec: 30,
  minMatchSec: 240,
  padSec: 5,
};

/** Output of scan_live_matches.py: one sample per `stepSec` = [t, playersNear, playersFar, motion]. */
export type LiveScan = {
  stepSec: number;
  durationSec: number;
  width: number;
  height: number;
  samples: [number, number, number, number][];
  thumbEverySec: number;
  thumbs: number[];
};

export type DetectedSegment = { startSec: number; endSec: number; quality: number };

/** Centered moving average over `halfWindow` samples each side. */
function movingAverage(values: number[], halfWindow: number): number[] {
  const n = values.length;
  const prefix = [0];
  for (const v of values) prefix.push(prefix[prefix.length - 1] + v);
  return values.map((_, i) => {
    const a = Math.max(0, i - halfWindow);
    const b = Math.min(n, i + halfWindow + 1);
    return (prefix[b] - prefix[a]) / (b - a);
  });
}

/**
 * Turns the scan into match segments: a moment is "play" when both halves have a player and at
 * least `minPlayers` of 4 are seen; play is smoothed, gaps up to `mergeGapSec` are bridged unless
 * the court stood empty for `emptyBreakSec` in them, and stretches shorter than `minMatchSec` are
 * dropped. `quality` = average share of the 4 players seen.
 *
 * Checked on the Padel Hubz C2 live (1:43:36): finds the match Jamal cut by hand at 29:50–39:45 as
 * 29:27–38:45, split from the one before it by a ~40 s empty court.
 */
export function detectLiveSegments(scan: LiveScan, p: SegmentParams): DetectedSegment[] {
  const { samples, stepSec } = scan;
  const n = samples.length;
  if (!n) return [];
  const raw = samples.map(([, near, far]) =>
    near >= 1 && far >= 1 && Math.min(near, 2) + Math.min(far, 2) >= p.minPlayers ? 1 : 0,
  );
  const active = movingAverage(raw, Math.max(0, Math.round(p.smoothSec / stepSec / 2))).map((v) => v >= 0.5);
  const seen = movingAverage(
    samples.map(([, near, far]) => Math.min(near, 2) + Math.min(far, 2)),
    Math.max(0, Math.round(p.emptyBreakSec / stepSec / 2)),
  );
  const emptyBetween = (a: number, b: number) => {
    if (p.emptyBreakSec <= 0) return false;
    for (let i = a; i < b; i++) if (seen[i] <= 1) return true;
    return false;
  };

  const runs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (!active[i]) continue;
    let j = i;
    while (j + 1 < n && active[j + 1]) j++;
    runs.push([i, j]);
    i = j;
  }
  const merged: [number, number][] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && (r[0] - last[1]) * stepSec <= p.mergeGapSec && !emptyBetween(last[1], r[0])) last[1] = r[1];
    else merged.push([...r]);
  }
  return merged
    .filter(([a, b]) => (b - a + 1) * stepSec >= p.minMatchSec)
    .map(([a, b]) => {
      let seen = 0;
      for (let i = a; i <= b; i++) seen += Math.min(samples[i][1], 2) + Math.min(samples[i][2], 2);
      return {
        startSec: Math.max(0, samples[a][0] - p.padSec),
        endSec: Math.min(scan.durationSec, samples[b][0] + stepSec + p.padSec),
        quality: seen / ((b - a + 1) * 4),
      };
    });
}

export type LocalJob = {
  id: string;
  mode?: JobMode;
  /** Set on match jobs cut from a full live. */
  parentId?: string;
  createdAt: string;
  title: string;
  kind: JobKind;
  date: string;
  venue: string;
  court: string;
  source: { type: "youtube"; url: string } | { type: "file"; path: string };
  startSec: number;
  endSec: number;
  /** Height every step ANALYSES at, at most: calibration, scan, tracking, tracking video (1080 = the
   * source's own resolution up to 1080p; jobs made before 9 Dec have 480). */
  maxHeight: number;
  /** YouTube is downloaded at the best resolution up to this height (1080). */
  downloadMaxHeight?: number;
  /** A1, A2 (team near the camera), B1, B2 (far team); "" = unnamed. */
  players: string[];
  /** Real score, e.g. "6-4" or "6-4, 3-6". Empty = estimated from rallies (not reliable). */
  officialScore: string | null;
  calibration: { points: CalibrationPoint[]; obsBarTopY: number | null } | null;
  /** Full live only: reviewed segments, the thresholds used, and the match jobs being processed. */
  segments?: LiveSegment[];
  segmentParams?: SegmentParams;
  matchJobs?: string[];
};

export type JobStatus = {
  step: JobStep;
  state: JobState;
  phase: string | null;
  progress: number;
  /** Current speed as the script reports it, e.g. "unduh 5.2MiB/s", "bola TrackNet 100 fps". */
  speed?: string | null;
  /** Estimated seconds left for the whole step (pace of the last ~2 minutes); null = not known yet. */
  etaSec?: number | null;
  /** `matches` step: seconds left for the match being processed. */
  phaseEtaSec?: number | null;
  pid: number | null;
  startedAt: string | null;
  updatedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  summary?: {
    shots?: number | null;
    rallies?: number | null;
    score?: string | null;
    scoreSource?: "resmi" | "estimasi" | null;
    gemini?: string | null;
    /** false when the colour ball tracker locked onto other things (shots/rallies not trustworthy). */
    ballReliable?: boolean | null;
    ballRate?: number | null;
    warnings?: string[];
    /** `matches` step */
    matchesDone?: number;
    matchesFailed?: { id: string; step: string; error: string | null }[];
  };
};

export type ChildJobSummary = {
  id: string;
  title: string;
  startSec: number;
  endSec: number;
  status: JobStatus | null;
  hasResult: boolean;
};

/**
 * Resolution picked in step 1: YouTube is downloaded at the best the video has up to this height, and
 * every step analyses at that same resolution (`maxHeight`), so the tracking video is as sharp as
 * the source. 1080p takes about 2x as long to process as 480p.
 */
export const DOWNLOAD_HEIGHTS = [
  { value: 1080, label: "Maks 1080p (rekomendasi)", liveSize: "±2 GB" },
  { value: 720, label: "Maks 720p", liveSize: "±1 GB" },
  { value: 480, label: "Maks 480p (paling hemat)", liveSize: "±0,5 GB" },
] as const;
export const DEFAULT_DOWNLOAD_HEIGHT = 1080;

/** `width`/`height` = analysis size; `source_*` = the downloaded/local video before downscaling. */
export type ClipInfo = {
  fps: number;
  width: number;
  height: number;
  source_width?: number;
  source_height?: number;
  duration_sec: number;
  size_mb: number;
  /** Second of the video that raw/frame.jpg (the calibration frame) was taken from. */
  ref_frame_sec?: number;
};

/** One finished (or failed) run of a step, from `<job>/runs.json` written by job_runner.py. */
export type StepRun = {
  step: JobStep;
  state: "done" | "error";
  startedAt: string;
  finishedAt: string;
  durationSec: number;
  /** Length of the job's video at the time (null before it was cut). */
  videoSec: number | null;
  /** Time per phase; for `matches` one entry per match (with its video length and whether it finished). */
  phases: { label: string; sec: number; videoSec?: number | null; ok?: boolean }[];
};

export type CalibrationResult = {
  meanErrorM: number;
  maxErrorM: number;
  pointCount: number;
  farCrop: [number, number, number, number];
  obsTopY: number;
};

export type JobDetail = {
  job: LocalJob;
  status: JobStatus | null;
  clipInfo: ClipInfo | null;
  hasRefFrame: boolean;
  calibration: CalibrationResult | null;
  hasResult: boolean;
  /** Full live: scan.json exists. */
  hasScan: boolean;
  /** Full live: the match jobs cut from it. */
  children: ChildJobSummary[];
  /** Bumps whenever a step finishes, for cache-busting image URLs. */
  version: string;
  /** How long past runs took, newest first. */
  runs: StepRun[];
  logTail: string;
};

export type JobListItem = Pick<LocalJob, "id" | "title" | "createdAt" | "venue" | "court" | "date" | "mode"> & {
  status: JobStatus | null;
  hasResult: boolean;
};

export type SetupReport = {
  pythonPath: string;
  pythonFound: boolean;
  packagesOk: boolean | null;
  packagesError: string | null;
  torchVersion: string | null;
  gpu: string | null;
  poseModel: boolean;
  /** TrackNetV3 ball model (poc-ai/vendor/tracknetv3/TrackNet_best.pt); without it the old colour tracker is used. */
  ballModel: boolean;
  geminiKey: boolean;
  platform: string;
};

export function isJobRunning(status: JobStatus | null): boolean {
  return status?.state === "running" || status?.state === "queued";
}

/** "1:02:03", "29:50" or "1790" -> seconds; null when unreadable. */
export function parseTimecode(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p.trim()))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p.trim()), 0);
}

/** Rough duration for progress text: 45 -> "45 dtk", 250 -> "4 mnt", 4000 -> "1 j 7 mnt". */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} dtk`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`;
}

/** Exact time a run took: "<1 dtk", "45 dtk", "5 mnt 12 dtk", "1 j 7 mnt". */
export function formatElapsed(sec: number): string {
  if (sec < 1) return "<1 dtk";
  const s = Math.round(sec);
  if (s < 60) return `${s} dtk`;
  if (s < 3600) return `${Math.floor(s / 60)} mnt${s % 60 ? ` ${s % 60} dtk` : ""}`;
  return `${Math.floor(s / 3600)} j ${Math.floor((s % 3600) / 60)} mnt`;
}

export function formatTimecode(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(r).padStart(2, "0")}`;
}

/** Query string that keeps the demo pages on one local job's result. */
export function localJobQuery(jobId: string): string {
  return `?source=job&job=${encodeURIComponent(jobId)}`;
}
