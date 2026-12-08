"use client";

import { useCallback, useEffect, useState } from "react";
import { isJobRunning, type JobListItem, type SetupReport } from "@/lib/aiLocal";
import { JobPanel } from "./JobPanel";
import { NewJobForm } from "./NewJobForm";
import { studioApi } from "./api";

function Check({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  return (
    <li className="flex gap-2 text-sm">
      <span aria-hidden className={ok === null ? "text-snow/40" : ok ? "text-win-soft" : "text-coral-soft"}>
        {ok === null ? "–" : ok ? "✓" : "✗"}
      </span>
      <span>{children}</span>
    </li>
  );
}

function SetupPanel({ report, onRefresh, refreshing }: { report: SetupReport | null; onRefresh: () => void; refreshing: boolean }) {
  const win = report?.platform === "win32";
  const py = win ? "poc-ai\\.venv\\Scripts\\python" : "poc-ai/.venv/bin/python";
  const ready = Boolean(report?.pythonFound && report.packagesOk);
  const [open, setOpen] = useState(false);
  const showGuide = open || (report !== null && !ready);

  return (
    <section className="rounded-xl border border-snow/10 p-4 sm:p-5 flex flex-col gap-3" aria-label="Kesiapan komputer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Kesiapan komputer ini</h2>
        <div className="flex gap-2">
          {ready && (
            <button type="button" className="btn" onClick={() => setOpen((v) => !v)}>
              {open ? "Tutup panduan" : "Panduan setup"}
            </button>
          )}
          <button type="button" className="btn" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? "Mengecek…" : "Cek ulang"}
          </button>
        </div>
      </div>
      {!report ? (
        <p className="text-sm text-snow/60">Mengecek Python, paket AI dan GPU… (pertama kali bisa ±30 detik)</p>
      ) : (
        <ul className="flex flex-col gap-1">
          <Check ok={report.pythonFound}>
            Python venv <code className="text-xs">{report.pythonPath}</code>
          </Check>
          <Check ok={report.packagesOk}>
            Paket AI (PyTorch, OpenCV, Ultralytics, yt-dlp){report.torchVersion ? ` · torch ${report.torchVersion}` : ""}
            {report.packagesError ? <span className="block text-xs text-coral-pale">{report.packagesError}</span> : null}
          </Check>
          <Check ok={report.packagesOk ? Boolean(report.gpu) : null}>
            {report.gpu ? `GPU: ${report.gpu}` : "GPU tidak terpakai, proses jalan di CPU (lebih lambat, tetap bisa)"}
          </Check>
          <Check ok={report.poseModel ? true : null}>
            Model YOLOv8n-Pose {report.poseModel ? "ada" : "akan diunduh otomatis saat proses AI pertama (±7 MB)"}
          </Check>
          <Check ok={report.ballModel}>
            {report.ballModel ? (
              "Model bola TrackNetV3 ada"
            ) : (
              <>
                Model bola TrackNetV3 tidak ada: bola memakai pelacak warna lama (banyak salah deteksi). Unduh{" "}
                <a href="https://github.com/qaz812345/TrackNetV3#inference" target="_blank" rel="noreferrer" className="text-volt">
                  TrackNetV3_ckpts.zip
                </a>
                , taruh <code>TrackNet_best.pt</code> di <code>poc-ai/vendor/tracknetv3/</code>
              </>
            )}
          </Check>
          <Check ok={report.geminiKey}>
            GEMINI_API_KEY {report.geminiKey ? "ada" : "tidak ada: catatan coach memakai template, bukan Gemini (tambahkan ke .env.local)"}
          </Check>
        </ul>
      )}
      {showGuide && (
        <div className="text-sm text-snow/80 flex flex-col gap-2">
          <p>Sekali saja, dari folder project (butuh Python 3.10–3.12):</p>
          <pre className="text-xs bg-black/40 rounded-lg p-3 overflow-auto">
            {[
              win ? "py -3.11 -m venv poc-ai\\.venv" : "python3 -m venv poc-ai/.venv",
              `${py} -m pip install --upgrade pip`,
              "# GPU NVIDIA (mis. RTX 3050):",
              `${py} -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124`,
              "# atau tanpa GPU:",
              `# ${py} -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu`,
              `${py} -m pip install -r ${win ? "poc-ai\\requirements.txt" : "poc-ai/requirements.txt"}`,
            ].join("\n")}
          </pre>
          <p>
            Python lain bisa dipakai lewat env <code>POC_PYTHON</code>. Paksa CPU/GPU tertentu dengan <code>POC_DEVICE=cpu</code> atau{" "}
            <code>cuda:0</code>.
          </p>
        </div>
      )}
    </section>
  );
}

function stateBadge(item: JobListItem) {
  const s = item.status;
  if (isJobRunning(s)) return { label: `${Math.round(s?.progress ?? 0)}%`, className: "bg-volt text-ink" };
  if (s?.state === "error") return { label: "gagal", className: "bg-loss/30 text-coral-pale" };
  if (item.mode === "live") return { label: "live", className: "bg-indigo text-snow" };
  if (item.hasResult) return { label: "selesai", className: "bg-win/30 text-win-soft" };
  return { label: "draft", className: "bg-snow/10 text-snow/70" };
}

/**
 * Local studio (/admin/ai): a full live is fetched → calibrated → scanned → cut into matches; a single
 * match is fetched → calibrated → analysed. Everything runs on this machine.
 */
export function AiLocalStudio({ initialJobId }: { initialJobId?: string }) {
  const [setup, setSetup] = useState<SetupReport | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [jobs, setJobs] = useState<JobListItem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(initialJobId ?? null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    try {
      const { jobs } = await studioApi<{ jobs: JobListItem[] }>("/api/ai-local/jobs");
      setJobs(jobs);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadSetup = useCallback((refresh: boolean) => {
    return studioApi<SetupReport>(`/api/ai-local/setup${refresh ? "?refresh=1" : ""}`)
      .then(setSetup)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setRefreshing(false));
  }, []);

  useEffect(() => {
    studioApi<{ jobs: JobListItem[] }>("/api/ai-local/jobs")
      .then(({ jobs }) => setJobs(jobs))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
    void loadSetup(false);
  }, [loadSetup]);

  // Keep the selected job in the URL so a reload comes back to it
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("job", selected);
    else url.searchParams.delete("job");
    window.history.replaceState(null, "", url);
  }, [selected]);

  const showForm = creating || (jobs !== null && jobs.length === 0 && !selected);

  return (
    <div className="flex flex-col gap-6">
        <SetupPanel
          report={setup}
          onRefresh={() => {
            setRefreshing(true);
            void loadSetup(true);
          }}
          refreshing={refreshing}
        />

        {error && (
          <p role="alert" className="text-sm text-coral-soft">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
          <aside className="flex flex-col gap-2" aria-label="Daftar job">
            <button
              type="button"
              className="btn btn-volt"
              onClick={() => {
                setCreating(true);
                setSelected(null);
              }}
            >
              + Analisis baru
            </button>
            {jobs === null ? (
              <p className="text-sm text-snow/60">Memuat…</p>
            ) : jobs.length === 0 ? (
              <p className="text-sm text-snow/60">Belum ada job.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {jobs.map((j) => {
                  const badge = stateBadge(j);
                  return (
                    <li key={j.id}>
                      <button
                        type="button"
                        aria-current={selected === j.id ? "true" : undefined}
                        onClick={() => {
                          setSelected(j.id);
                          setCreating(false);
                        }}
                        className={`w-full text-left rounded-lg px-3 py-2 border-0 text-snow ${
                          selected === j.id ? "bg-indigo" : "bg-snow/[0.05] hover:bg-snow/10"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm truncate">{j.title}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>{badge.label}</span>
                        </span>
                        <span className="block text-xs text-snow/50 truncate">
                          {[j.venue, j.court, j.date].filter(Boolean).join(" · ")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          <div className="min-w-0 rounded-xl bg-snow/[0.03] p-4 sm:p-6">
            {showForm ? (
              <NewJobForm
                onCreated={(job) => {
                  setCreating(false);
                  setSelected(job.id);
                  void loadJobs();
                }}
                onCancel={jobs && jobs.length > 0 ? () => setCreating(false) : undefined}
              />
            ) : selected ? (
              <JobPanel
                key={selected}
                jobId={selected}
                onChanged={loadJobs}
                onDeleted={() => {
                  setSelected(null);
                  void loadJobs();
                }}
                onOpenJob={(id) => {
                  setSelected(id);
                  setCreating(false);
                }}
              />
            ) : (
              <p className="text-snow/60">Pilih job di kiri, atau buat analisis baru.</p>
            )}
          </div>
        </div>
    </div>
  );
}
