"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_DOWNLOAD_HEIGHT,
  DOWNLOAD_HEIGHTS,
  formatDuration,
  formatElapsed,
  formatTimecode,
  isJobRunning,
  localJobQuery,
  type ChildJobSummary,
  type JobDetail,
  type JobStep,
  type JobStatus,
  type LiveScan,
  type LiveSegment,
  type SegmentParams,
  type StepRun,
} from "@/lib/aiLocal";
import { CalibrationEditor } from "./CalibrationEditor";
import { LiveSegmentsReview } from "./LiveSegmentsReview";
import { RefFramePicker } from "./RefFramePicker";
import { jobFileUrl, studioApi } from "./api";

const STEP_LABEL: Record<JobStep, string> = {
  prepare: "Ambil video",
  calibrate: "Kalibrasi",
  analyze: "Proses AI",
  scan: "Scan match",
  matches: "Proses per match",
};

function resultLinks(jobId: string): [string, string][] {
  const q = localJobQuery(jobId);
  return [
    [`/ai-demo/match${q}`, "Match (video + statistik)"],
    [`/ai-demo${q}`, "Rekaman event · Temukan dirimu"],
    [`/ai-demo/hub${q}`, "Hub /ai"],
    [`/akun-demo${q}`, "Profil + Statistik AI"],
  ];
}

function childBadge(c: ChildJobSummary): { label: string; className: string } {
  const s = c.status;
  if (isJobRunning(s)) return { label: `${s?.step === "analyze" ? "AI" : s?.step === "prepare" ? "potong" : "kalibrasi"} ${Math.round(s?.progress ?? 0)}%`, className: "bg-volt text-ink" };
  if (s?.state === "error" || s?.state === "cancelled") return { label: "gagal", className: "bg-loss/30 text-coral-pale" };
  if (c.hasResult) return { label: "selesai", className: "bg-win/30 text-win-soft" };
  return { label: "antre", className: "bg-snow/10 text-snow/70" };
}

function StepCard({
  n,
  title,
  done,
  locked,
  run,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  locked?: boolean;
  /** Latest run of this step, to show how long it took. */
  run?: StepRun;
  children: React.ReactNode;
}) {
  return (
    <section className={`rounded-xl border border-snow/10 p-4 sm:p-5 ${locked ? "opacity-50" : ""}`}>
      <h3 className="flex items-center gap-2 font-bold mb-3">
        <span
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-sm ${
            done ? "bg-win text-snow" : "bg-snow/15 text-snow"
          }`}
          aria-hidden
        >
          {done ? "✓" : n}
        </span>
        {title}
        {run && (
          <span className={`ml-auto text-xs font-normal ${run.state === "done" ? "text-snow/50" : "text-coral-soft"}`}>
            {run.state === "done" ? "selesai dalam" : "gagal setelah"} {formatElapsed(run.durationSec)}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

function QualityWarnings({ warnings }: { warnings?: string[] }) {
  if (!warnings?.length) return null;
  return (
    <ul role="alert" className="flex flex-col gap-1 rounded-lg bg-coral/15 border border-coral/40 px-3 py-2 text-sm text-coral-pale">
      {warnings.map((w) => (
        <li key={w}>⚠️ {w}</li>
      ))}
    </ul>
  );
}

function RunHistory({ runs }: { runs: StepRun[] }) {
  return (
    <details className="rounded-xl border border-snow/10 p-4">
      <summary className="cursor-pointer text-sm font-bold">Riwayat waktu proses ({runs.length})</summary>
      <ul className="mt-3 flex flex-col gap-2 text-sm">
        {runs.map((r) => {
          const when = new Date(r.startedAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
          const perVideo = r.videoSec && r.step !== "calibrate" && r.step !== "matches" ? r.durationSec / r.videoSec : null;
          const parts = r.step === "matches" || r.phases.length > 1 ? r.phases : [];
          return (
            <li key={`${r.step}-${r.startedAt}`} className="border-b border-snow/10 pb-2 last:border-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <b>{STEP_LABEL[r.step]}</b>
                <span className={r.state === "done" ? "" : "text-coral-soft"}>
                  {r.state === "done" ? "" : "gagal setelah "}
                  {formatElapsed(r.durationSec)}
                </span>
                {perVideo != null && (
                  <span className="text-snow/50">
                    · video {formatTimecode(r.videoSec!)} ({perVideo.toLocaleString("id-ID", { maximumFractionDigits: 2 })}× durasi video)
                  </span>
                )}
                <span className="ml-auto text-xs text-snow/50">{when}</span>
              </div>
              {parts.length > 0 && (
                <p className="text-xs text-snow/60">
                  {parts
                    .map(
                      (p) =>
                        `${p.label} ${p.ok === false ? "gagal setelah " : ""}${formatElapsed(p.sec)}${p.videoSec ? ` (video ${formatTimecode(p.videoSec)})` : ""}`,
                    )
                    .join(" · ")}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ProgressBar({ status }: { status: JobStatus }) {
  // Both stamps come from the same writer, so their difference is the running time at the last update.
  const elapsed =
    status.startedAt && status.updatedAt ? (Date.parse(status.updatedAt) - Date.parse(status.startedAt)) / 1000 : NaN;
  const info = [status.speed, Number.isFinite(elapsed) && elapsed >= 1 ? `berjalan ${formatTimecode(elapsed)}` : null];
  const left =
    status.etaSec == null
      ? "menghitung sisa waktu…"
      : status.phaseEtaSec != null
        ? `match ini ±${formatDuration(status.phaseEtaSec)} · semua ±${formatDuration(status.etaSec)} lagi`
        : `±${formatDuration(status.etaSec)} lagi`;
  return (
    <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
      <div className="flex justify-between text-sm">
        <span>{status.phase ?? "Menunggu"}…</span>
        <span className="font-mono">{Math.round(status.progress)}%</span>
      </div>
      <div className="h-2 rounded-full bg-snow/10 overflow-hidden">
        <div className="h-full bg-volt transition-[width] duration-500" style={{ width: `${Math.max(3, status.progress)}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-snow/60">
        <span>{info.filter(Boolean).join(" · ")}</span>
        <span>{left}</span>
      </div>
    </div>
  );
}

export function JobPanel({
  jobId,
  onChanged,
  onDeleted,
  onOpenJob,
}: {
  jobId: string;
  onChanged: () => void;
  onDeleted: () => void;
  /** Open another job in the studio (a live's match jobs, or back to the live). */
  onOpenJob: (id: string) => void;
}) {
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [scan, setScan] = useState<LiveScan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editCalibration, setEditCalibration] = useState(false);
  /** Resolution picked in step 1; null = what job.json has. */
  const [downloadHeight, setDownloadHeight] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await studioApi<JobDetail>(`/api/ai-local/jobs/${encodeURIComponent(jobId)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [jobId]);

  // First load (the parent remounts this panel per job via `key`, so state starts fresh)
  useEffect(() => {
    studioApi<JobDetail>(`/api/ai-local/jobs/${encodeURIComponent(jobId)}`)
      .then(setDetail)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, [jobId]);

  const running = isJobRunning(detail?.status ?? null);
  // A match re-processed on its own runs in its child job, not in this one: keep polling for its badge
  const childRunning = (detail?.children ?? []).some((c) => isJobRunning(c.status));
  useEffect(() => {
    if (!running && !childRunning) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [running, childRunning, load]);

  // Full live: fetch the scan once it exists, and again after a rescan finishes
  const scanKey = detail?.hasScan ? (detail.status?.step === "scan" ? `scan:${detail.status.finishedAt}` : "scan") : null;
  useEffect(() => {
    if (!scanKey) return;
    studioApi<LiveScan>(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/scan`)
      .then(setScan)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, [jobId, scanKey]);

  // Tell the list when a step finishes so its badges update
  const finishedAt = detail?.status?.finishedAt;
  useEffect(() => {
    if (finishedAt) onChanged();
  }, [finishedAt, onChanged]);

  /** Runs an API call, then reloads the job; resolves false (with the error shown) when it failed. */
  async function act(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      onChanged();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const run = (step: JobStep, extra?: { resolution: number }) =>
    act(() => studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/run`, { method: "POST", body: { step, ...extra } }));
  /** Re-runs only the AI step of one cut match (its clip and calibration are kept). */
  const reanalyzeMatch = (childId: string) =>
    act(() => studioApi(`/api/ai-local/jobs/${encodeURIComponent(childId)}/run`, { method: "POST", body: { step: "analyze" } }));

  if (!detail) {
    return <p className="text-snow/60">{error ?? "Memuat job…"}</p>;
  }

  const { job, status, clipInfo, calibration } = detail;
  const stepRunning = (step: JobStep) => running && status?.step === step;
  const lastRun = (step: JobStep) => (running && status?.step === step ? undefined : detail.runs.find((r) => r.step === step));
  const stepFailed = (step: JobStep) =>
    status?.step === step && (status.state === "error" || status.state === "cancelled") ? status : null;
  const prepared = Boolean(clipInfo && detail.hasRefFrame);
  const frameUrl = jobFileUrl(job.id, "raw/frame.jpg", `${detail.version}-${clipInfo?.ref_frame_sec ?? ""}`);
  const live = job.mode === "live";
  const fromYoutube = job.source.type === "youtube";
  // Older jobs analysed at 480 while downloading 1080: show what they analyse at
  const height = downloadHeight ?? (job.maxHeight || DEFAULT_DOWNLOAD_HEIGHT);
  const heightOption = DOWNLOAD_HEIGHTS.find((h) => h.value === height) ?? DOWNLOAD_HEIGHTS[0];
  const scanned = Boolean(detail.hasScan && scan);
  const children = detail.children ?? [];
  const saveSegments = (segments: LiveSegment[], params: SegmentParams, process: boolean) =>
    act(() =>
      studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/matches`, { method: "POST", body: { segments, params, process } }),
    );

  function failure(step: JobStep) {
    const failed = stepFailed(step);
    if (!failed) return null;
    return (
      <p role="alert" className="text-sm text-coral-soft mt-2">
        {failed.state === "cancelled" ? "Dibatalkan." : `Gagal: ${failed.error}`}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {job.parentId && (
            <button type="button" className="p-0 border-0 bg-transparent text-sm text-snow/70 hover:text-volt mb-1" onClick={() => onOpenJob(job.parentId!)}>
              ← Kembali ke live penuh
            </button>
          )}
          <h2 className="text-xl font-bold">
            {job.title}
            {live && <span className="ml-2 align-middle text-xs rounded-full px-2 py-0.5 bg-indigo">live penuh</span>}
          </h2>
          <p className="text-sm text-snow/60">
            {[job.venue, job.court, job.date].filter(Boolean).join(" · ")} ·{" "}
            {live ? (clipInfo ? `durasi ${formatTimecode(clipInfo.duration_sec)}` : "seluruh video") : `menit ${formatTimecode(job.startSec)}–${formatTimecode(job.endSec)}`} ·{" "}
            {job.source.type === "youtube" ? (
              <a href={job.source.url} target="_blank" rel="noreferrer" className="text-volt">
                sumber YouTube
              </a>
            ) : (
              <span className="font-mono">{job.source.path}</span>
            )}
          </p>
          {!live && !job.officialScore && (
            <p className="text-xs text-coral-pale mt-1">Skor resmi tidak diisi: skor di hasil akan berupa tebakan dari rally.</p>
          )}
        </div>
        <div className="flex gap-2">
          {running && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => act(() => studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" }))}
            >
              Batalkan {status ? STEP_LABEL[status.step].toLowerCase() : ""}
            </button>
          )}
          {!running && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => {
                if (!window.confirm(`Hapus job "${job.title}" beserta video dan hasilnya dari komputer ini?`)) return;
                void act(async () => {
                  await studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" });
                  onDeleted();
                });
              }}
            >
              Hapus job
            </button>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="text-sm text-coral-soft">
          {error}
        </p>
      )}

      <StepCard n={1} title={live ? "Ambil video live penuh" : "Ambil video"} done={prepared} run={lastRun("prepare")}>
        {stepRunning("prepare") && status ? (
          <ProgressBar status={status} />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {clipInfo && (
              <span className="text-sm text-snow/70">
                {clipInfo.source_height && clipInfo.source_height !== clipInfo.height
                  ? `sumber ${clipInfo.source_width}×${clipInfo.source_height} → analisis ${clipInfo.width}×${clipInfo.height}`
                  : `${clipInfo.width}×${clipInfo.height}`}{" "}
                · {Math.round(clipInfo.fps)} fps · {formatTimecode(clipInfo.duration_sec)} · {clipInfo.size_mb} MB
              </span>
            )}
            <label className="flex items-center gap-2 text-sm text-snow/70">
              Resolusi
              <select
                className="field w-auto py-2"
                value={heightOption.value}
                disabled={busy || running}
                onChange={(e) => setDownloadHeight(Number(e.target.value))}
              >
                {DOWNLOAD_HEIGHTS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={`btn ${prepared ? "" : "btn-volt"}`}
              disabled={busy || running}
              onClick={() => run("prepare", { resolution: heightOption.value })}
            >
              {prepared ? "Ambil ulang" : "Mulai ambil video"}
            </button>
            <span className="text-xs text-snow/50">
              {fromYoutube ? "Diambil resolusi tertinggi yang ada sampai pilihan ini" : "File dipakai sampai resolusi ini"}, dan
              AI menganalisis di resolusi yang sama (1080p ±2× lebih lama dari 480p).
              {fromYoutube && live && !prepared && ` Live 2 jam ${heightOption.liveSize}, lama unduh tergantung internet.`}
              {prepared &&
                ` Ambil ulang menghapus hasil scan & AI job ini. Titik kalibrasi tetap dipakai (ikut diskalakan)${
                  fromYoutube && live ? ", dan video yang sudah terunduh di resolusi ini tidak diunduh lagi" : ""
                }.`}
            </span>
          </div>
        )}
        {failure("prepare")}
      </StepCard>

      <StepCard n={2} title="Kalibrasi lapangan" done={Boolean(calibration)} locked={!prepared} run={lastRun("calibrate")}>
        {!prepared ? (
          <p className="text-sm text-snow/60">Tersedia setelah video diambil.</p>
        ) : stepRunning("calibrate") && status ? (
          <ProgressBar status={status} />
        ) : clipInfo ? (
          <div className="flex flex-col gap-3">
            <RefFramePicker
              jobId={job.id}
              durationSec={clipInfo.duration_sec}
              currentSec={clipInfo.ref_frame_sec ?? null}
              width={clipInfo.width}
              height={clipInfo.height}
              busy={busy || running}
              onPick={(sec) =>
                act(() => studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/ref-frame`, { method: "POST", body: { sec } }))
              }
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- local job image served by the dev API */}
            <img
              src={calibration ? jobFileUrl(job.id, "calibration_preview.jpg", detail.version) : frameUrl}
              alt={calibration ? "Hasil kalibrasi: garis lapangan, area analisis dan crop lapangan jauh" : "Frame referensi untuk kalibrasi"}
              className="w-full rounded-lg"
            />
            {calibration ? (
              <p className="text-sm text-snow/70">
                {calibration.pointCount} titik · selisih rata-rata{" "}
                <b className={calibration.meanErrorM > 0.3 ? "text-coral-soft" : "text-win-soft"}>{calibration.meanErrorM.toFixed(2)} m</b>{" "}
                (maks {calibration.maxErrorM.toFixed(2)} m). Hijau = garis lapangan, ungu = area zoom pemain jauh, kuning = area yang dianalisis,
                merah = batas bawah.
              </p>
            ) : (
              <p className="text-sm text-snow/70">Belum dikalibrasi. Tandai titik-titik lapangan di layar penuh, bisa di-zoom untuk presisi.</p>
            )}
            <div>
              <button
                type="button"
                className={`btn ${calibration ? "" : "btn-volt"}`}
                disabled={busy || running}
                onClick={() => setEditCalibration(true)}
              >
                {calibration ? "Ubah kalibrasi" : "Kalibrasi"}
              </button>
            </div>
            {editCalibration && (
              <CalibrationEditor
                frameUrl={frameUrl}
                width={clipInfo.width}
                height={clipInfo.height}
                initialPoints={job.calibration?.points ?? []}
                initialObsTopY={job.calibration?.obsBarTopY ?? null}
                saving={busy}
                onClose={() => setEditCalibration(false)}
                onSave={(points, obsBarTopY) => {
                  void act(() =>
                    studioApi(`/api/ai-local/jobs/${encodeURIComponent(jobId)}/calibration`, {
                      method: "PUT",
                      body: { points, obsBarTopY },
                    }),
                  ).then((ok) => ok && setEditCalibration(false));
                }}
              />
            )}
          </div>
        ) : null}
        {failure("calibrate")}
      </StepCard>

      {live ? (
        <>
          <StepCard n={3} title="Scan match di seluruh live" done={detail.hasScan} locked={!calibration} run={lastRun("scan")}>
            {!calibration ? (
              <p className="text-sm text-snow/60">Tersedia setelah kalibrasi disimpan.</p>
            ) : stepRunning("scan") && status ? (
              <div className="flex flex-col gap-2">
                <ProgressBar status={status} />
                <p className="text-xs text-snow/50">AI menghitung pemain di lapangan tiap 2 detik. Di GPU ±5 menit untuk live 1,5 jam.</p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={`btn ${detail.hasScan ? "" : "btn-volt"}`} disabled={busy || running} onClick={() => run("scan")}>
                  {detail.hasScan ? "Scan ulang" : "Mulai scan"}
                </button>
                <span className="text-xs text-snow/50">Scan hanya mengukur. Potongan match bisa diatur ulang tanpa scan lagi.</span>
              </div>
            )}
            {failure("scan")}
          </StepCard>

          <StepCard n={4} title="Review potongan match" done={children.length > 0} locked={!scanned}>
            {!scanned ? (
              <p className="text-sm text-snow/60">{detail.hasScan ? "Memuat hasil scan…" : "Tersedia setelah scan selesai."}</p>
            ) : stepRunning("matches") ? (
              <p className="text-sm text-snow/60">Match sedang diproses. Potongan bisa diubah lagi setelah selesai.</p>
            ) : (
              scan && (
                <LiveSegmentsReview
                  key={`${scanKey}:${detail.version}:${(job.matchJobs ?? []).join(",")}`}
                  jobId={job.id}
                  scan={scan}
                  version={detail.version}
                  initialSegments={job.segments ?? []}
                  initialParams={job.segmentParams ?? null}
                  busy={busy || running}
                  onSave={(segments, params, process) => void saveSegments(segments, params, process)}
                />
              )
            )}
          </StepCard>

          <StepCard n={5} title="Proses & hasil per match" done={children.length > 0 && children.every((c) => c.hasResult)} locked={children.length === 0} run={lastRun("matches")}>
            {children.length === 0 ? (
              <p className="text-sm text-snow/60">Tersedia setelah potongan match diproses.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {stepRunning("matches") && status && <ProgressBar status={status} />}
                {status?.step === "matches" && status.state === "done" && status.summary && (
                  <p className="text-sm text-snow/80">
                    {status.summary.matchesDone ?? 0} match selesai
                    {status.summary.matchesFailed?.length ? `, ${status.summary.matchesFailed.length} gagal (lihat log match-nya)` : ""}.
                  </p>
                )}
                <ul className="flex flex-col gap-2">
                  {children.map((c, i) => {
                    const badge = childBadge(c);
                    return (
                      <li key={c.id} className="rounded-lg border border-snow/10 p-3 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">M{i + 1}</span>
                          <span className="text-sm text-snow/70 font-mono">
                            {formatTimecode(c.startSec)}–{formatTimecode(c.endSec)}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>{badge.label}</span>
                          {c.status?.summary?.shots != null && (
                            <span className="text-sm text-snow/70">
                              {c.status.summary.shots} pukulan · {c.status.summary.rallies ?? 0} rally · skor {c.status.summary.score}
                            </span>
                          )}
                          <span className="ml-auto flex gap-2">
                            {(c.hasResult || c.status?.state === "error" || c.status?.state === "cancelled") && (
                              <button
                                type="button"
                                className="btn !py-1"
                                disabled={busy || running || childRunning}
                                title="Jalankan ulang proses AI match ini (potongan & kalibrasi tetap)"
                                onClick={() => void reanalyzeMatch(c.id)}
                              >
                                Proses ulang
                              </button>
                            )}
                            <button type="button" className="btn !py-1" onClick={() => onOpenJob(c.id)}>
                              Buka job match
                            </button>
                          </span>
                        </div>
                        {c.status?.state === "error" && c.status.error && <p className="text-sm text-coral-soft">Gagal: {c.status.error}</p>}
                        {c.hasResult && <QualityWarnings warnings={c.status?.summary?.warnings} />}
                        {c.hasResult && (
                          <div className="flex flex-wrap gap-2">
                            {resultLinks(c.id).map(([href, label]) => (
                              <Link key={href} href={href} className="btn btn-volt !py-1 no-underline text-sm">
                                {label}
                              </Link>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {!running && (
                  <div>
                    <button type="button" className="btn" disabled={busy || childRunning} onClick={() => run("matches")}>
                      Proses ulang semua match
                    </button>
                  </div>
                )}
              </div>
            )}
            {failure("matches")}
          </StepCard>
        </>
      ) : (
        <>
      <StepCard n={3} title="Proses AI" done={detail.hasResult} locked={!calibration} run={lastRun("analyze")}>
        {!calibration ? (
          <p className="text-sm text-snow/60">Tersedia setelah kalibrasi disimpan.</p>
        ) : stepRunning("analyze") && status ? (
          <div className="flex flex-col gap-2">
            <ProgressBar status={status} />
            <p className="text-xs text-snow/50">
              Kira-kira setengah durasi match di CPU, lebih cepat dengan GPU. Tab ini boleh ditutup, proses tetap jalan di terminal{" "}
              <code>npm run dev</code>.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {detail.hasResult && status?.step === "analyze" && status.summary && (
              <p className="text-sm text-snow/80">
                {status.summary.shots ?? 0} pukulan · {status.summary.rallies ?? 0} rally · skor {status.summary.score} (
                {status.summary.scoreSource === "resmi" ? "resmi" : "tebakan"}) · catatan coach:{" "}
                {status.summary.gemini === "success" ? "Gemini" : "template (Gemini tidak tersedia)"}
              </p>
            )}
            {detail.hasResult && status?.step === "analyze" && <QualityWarnings warnings={status.summary?.warnings} />}
            <div>
              <button type="button" className={`btn ${detail.hasResult ? "" : "btn-volt"}`} disabled={busy || running} onClick={() => run("analyze")}>
                {detail.hasResult ? "Proses ulang" : "Mulai proses AI"}
              </button>
            </div>
          </div>
        )}
        {failure("analyze")}
      </StepCard>

      <StepCard n={4} title="Lihat hasil" done={false} locked={!detail.hasResult}>
        {detail.hasResult ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              {resultLinks(job.id).map(([href, label]) => (
                <Link key={href} href={href} className="btn btn-volt no-underline">
                  {label}
                </Link>
              ))}
            </div>
            <p className="text-xs text-snow/50">Hasil hanya ada di komputer ini (folder poc-ai/jobs). Tidak ada yang dikirim ke database atau R2.</p>
          </div>
        ) : (
          <p className="text-sm text-snow/60">Tersedia setelah proses AI selesai.</p>
        )}
      </StepCard>
        </>
      )}

      {detail.runs.length > 0 && <RunHistory runs={detail.runs} />}

      {detail.logTail && (
        <details className="rounded-xl border border-snow/10 p-4" open={Boolean(stepFailed(status?.step ?? "prepare"))}>
          <summary className="cursor-pointer text-sm font-bold">Log proses</summary>
          <pre className="mt-3 max-h-80 overflow-auto text-xs text-snow/70 whitespace-pre-wrap break-all">{detail.logTail}</pre>
        </details>
      )}
    </div>
  );
}
