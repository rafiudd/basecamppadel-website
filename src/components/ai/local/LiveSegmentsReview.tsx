"use client";

import { useMemo, useRef, useState } from "react";
import {
  DEFAULT_SEGMENT_PARAMS,
  detectLiveSegments,
  formatTimecode,
  parseTimecode,
  type LiveScan,
  type LiveSegment,
  type SegmentParams,
} from "@/lib/aiLocal";
import { jobFileUrl } from "./api";
import { VideoControls, handleVideoKey } from "../VideoControls";

const PLAYER_SLOTS = ["A1 · dekat, kiri", "A2 · dekat, kanan", "B1 · jauh, kiri", "B2 · jauh, kanan"];
const TIMELINE_COLS = 600;

const PARAM_FIELDS: { key: keyof SegmentParams; label: string; min: number; max: number; step: number; unit: string; hint: string }[] = [
  { key: "minPlayers", label: "Min. pemain terlihat", min: 2, max: 4, step: 1, unit: "/4", hint: "Berapa dari 4 pemain yang harus terdeteksi agar dihitung sedang main." },
  { key: "smoothSec", label: "Penghalus", min: 0, max: 120, step: 5, unit: " dtk", hint: "Deteksi yang hilang sebentar (pemain tertutup, ambil bola) diabaikan." },
  { key: "mergeGapSec", label: "Jeda masih 1 match", min: 0, max: 600, step: 15, unit: " dtk", hint: "Istirahat ganti sisi / antar set sampai selama ini tetap dianggap match yang sama." },
  { key: "emptyBreakSec", label: "Lapangan kosong = ganti match", min: 0, max: 120, step: 10, unit: " dtk", hint: "Jeda dengan lapangan (hampir) kosong selama ini selalu memisahkan match. 0 = mati." },
  { key: "minMatchSec", label: "Durasi min. match", min: 60, max: 1800, step: 30, unit: " dtk", hint: "Yang lebih pendek dianggap pemanasan, bukan match." },
  { key: "padSec", label: "Tambahan awal/akhir", min: 0, max: 60, step: 5, unit: " dtk", hint: "Potongan dilebarkan sedikit agar servis pertama tidak terpotong." },
];

function newId(): string {
  return `s${Math.random().toString(36).slice(2, 9)}`;
}

function blankSegment(startSec: number, endSec: number): LiveSegment {
  return { id: newId(), startSec, endSec, include: true, players: ["", "", "", ""], officialScore: null };
}

/** Average share of the 4 players seen between two times (how "match-like" a stretch looks). */
function segmentQuality(scan: LiveScan, startSec: number, endSec: number): number | null {
  let seen = 0;
  let n = 0;
  for (const [t, near, far] of scan.samples) {
    if (t < startSec || t > endSec) continue;
    seen += Math.min(near, 2) + Math.min(far, 2);
    n++;
  }
  return n ? seen / (n * 4) : null;
}

function nearestThumb(scan: LiveScan, sec: number): number | null {
  if (!scan.thumbs.length) return null;
  return scan.thumbs.reduce((best, t) => (Math.abs(t - sec) < Math.abs(best - sec) ? t : best), scan.thumbs[0]);
}

/** mm:ss text box that commits on blur / Enter and snaps back when the text isn't a time. */
function TimeField({ value, onChange, label }: { value: number; onChange: (sec: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const sec = parseTimecode(text);
    if (sec !== null) onChange(sec);
    setText(null);
  };
  return (
    <input
      className="field font-mono !py-1.5 !px-2 w-[92px] text-sm"
      aria-label={label}
      value={text ?? formatTimecode(value)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}

/**
 * Review step of a full live: the scan as a timeline (players seen on court over time), the match
 * segments found from it, and tools to fix them by eye against the live video before cutting.
 */
export function LiveSegmentsReview({
  jobId,
  scan,
  version,
  initialSegments,
  initialParams,
  busy,
  onSave,
}: {
  jobId: string;
  scan: LiveScan;
  version?: string;
  initialSegments: LiveSegment[];
  initialParams: SegmentParams | null;
  busy: boolean;
  onSave: (segments: LiveSegment[], params: SegmentParams, process: boolean) => void;
}) {
  const [params, setParams] = useState<SegmentParams>({ ...DEFAULT_SEGMENT_PARAMS, ...initialParams });
  const [segments, setSegments] = useState<LiveSegment[]>(() =>
    initialSegments.length
      ? initialSegments
      : detectLiveSegments(scan, { ...DEFAULT_SEGMENT_PARAMS, ...initialParams }).map((d) => blankSegment(Math.round(d.startSec), Math.round(d.endSec))),
  );
  const [dirty, setDirty] = useState(false);
  const [openPlayers, setOpenPlayers] = useState<string | null>(null);
  const [videoTime, setVideoTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const duration = scan.durationSec;

  const detected = useMemo(() => detectLiveSegments(scan, params), [scan, params]);

  // Timeline columns: average players seen (0–4) per column
  const columns = useMemo(() => {
    const cols = Array.from({ length: TIMELINE_COLS }, () => ({ sum: 0, n: 0 }));
    for (const [t, near, far] of scan.samples) {
      const c = Math.min(TIMELINE_COLS - 1, Math.floor((t / duration) * TIMELINE_COLS));
      cols[c].sum += Math.min(near, 2) + Math.min(far, 2);
      cols[c].n++;
    }
    return cols.map((c) => (c.n ? c.sum / c.n : 0));
  }, [scan, duration]);

  function update(next: LiveSegment[]) {
    setSegments([...next].sort((a, b) => a.startSec - b.startSec));
    setDirty(true);
  }
  function patch(id: string, changes: Partial<LiveSegment>) {
    update(segments.map((s) => (s.id === id ? { ...s, ...changes } : s)));
  }
  function seek(sec: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = sec;
    setVideoTime(sec);
    v.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function applyDetection() {
    if (dirty && !window.confirm("Ganti potongan yang sudah kamu ubah dengan hasil deteksi ulang?")) return;
    update(detected.map((d) => blankSegment(Math.round(d.startSec), Math.round(d.endSec))));
  }

  const included = segments.filter((s) => s.include);
  const invalid = segments.filter((s) => s.endSec - s.startSec < 20);
  const now = Math.round(videoTime);

  return (
    <div className="flex flex-col gap-5">
      {/* Timeline */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-snow/60">
          <span>
            Tinggi batang = rata-rata pemain terlihat di lapangan (0–4). Kotak kuning = potongan match. Klik timeline untuk memutar video di menit itu.
          </span>
          <span className="font-mono">
            {scan.samples.length} sampel · 1 per {scan.stepSec} dtk · {formatTimecode(duration)}
          </span>
        </div>
        <svg
          viewBox={`0 0 ${TIMELINE_COLS} 100`}
          preserveAspectRatio="none"
          className="w-full h-28 rounded-lg bg-black/40 cursor-crosshair"
          role="img"
          aria-label="Timeline jumlah pemain terlihat sepanjang live"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(Math.round(((e.clientX - r.left) / r.width) * duration));
          }}
        >
          {segments.map((s, i) => {
            const x = (s.startSec / duration) * TIMELINE_COLS;
            const w = Math.max(1, ((s.endSec - s.startSec) / duration) * TIMELINE_COLS);
            return (
              <g key={s.id}>
                <rect x={x} y={0} width={w} height={100} className={s.include ? "fill-volt/25" : "fill-snow/10"} />
                <rect x={x} y={0} width={w} height={3} className={s.include ? "fill-volt" : "fill-snow/40"} />
                <text x={x + 2} y={14} className="fill-snow text-[10px] font-bold" style={{ fontSize: 10 }}>
                  M{i + 1}
                </text>
              </g>
            );
          })}
          {columns.map((v, i) => (
            <rect
              key={i}
              x={i}
              y={100 - v * 20}
              width={1}
              height={v * 20}
              className={v >= params.minPlayers ? "fill-win-soft" : v >= 1 ? "fill-snow/40" : "fill-snow/10"}
            />
          ))}
          <line x1={0} x2={TIMELINE_COLS} y1={100 - params.minPlayers * 20} y2={100 - params.minPlayers * 20} className="stroke-coral-soft" strokeDasharray="4 3" strokeWidth={0.6} />
          <line
            x1={(videoTime / duration) * TIMELINE_COLS}
            x2={(videoTime / duration) * TIMELINE_COLS}
            y1={0}
            y2={100}
            className="stroke-snow"
            strokeWidth={1}
          />
        </svg>
      </div>

      {/* Detection thresholds */}
      <details className="rounded-lg border border-snow/10 p-3">
        <summary className="cursor-pointer text-sm font-bold">
          Pengaturan deteksi · {detected.length} match terdeteksi dengan pengaturan ini
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
          {PARAM_FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1">
              <span className="flex justify-between text-sm">
                <span>{f.label}</span>
                <span className="font-mono text-volt">
                  {params[f.key]}
                  {f.unit}
                </span>
              </span>
              <input
                type="range"
                min={f.min}
                max={f.max}
                step={f.step}
                value={params[f.key]}
                onChange={(e) => setParams((p) => ({ ...p, [f.key]: Number(e.target.value) }))}
              />
              <span className="text-xs text-snow/50">{f.hint}</span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" className="btn btn-volt" onClick={applyDetection} disabled={busy}>
            Pakai hasil deteksi ({detected.length} match)
          </button>
          <button type="button" className="btn" onClick={() => setParams(DEFAULT_SEGMENT_PARAMS)} disabled={busy}>
            Reset pengaturan
          </button>
        </div>
      </details>

      {/* Live video for checking cuts by eye */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_260px] gap-3 items-start">
        <div className="flex flex-col gap-2" onKeyDown={(e) => handleVideoKey(e, videoRef.current)}>
          <video
            ref={videoRef}
            src={jobFileUrl(jobId, "video", version)}
            controls
            preload="metadata"
            className="w-full rounded-lg bg-black"
            onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
            onSeeked={(e) => setVideoTime(e.currentTarget.currentTime)}
          />
          <VideoControls videoRef={videoRef} />
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-snow/70">
            Posisi video: <b className="font-mono text-snow">{formatTimecode(now)}</b>
          </p>
          <p className="text-xs text-snow/50">
            Putar video ke awal/akhir match yang benar, lalu pakai tombol <b>⇤ / ⇥</b> di potongan untuk mengambil waktu video.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => update([...segments, blankSegment(now, Math.min(Math.round(duration), now + 600))])}
          >
            + Potongan baru mulai {formatTimecode(now)}
          </button>
        </div>
      </div>

      {/* Segment list */}
      <div className="flex flex-col gap-2">
        <h4 className="font-bold text-sm">
          {segments.length} potongan · {included.length} dicentang untuk diproses
        </h4>
        {segments.length === 0 && (
          <p className="text-sm text-snow/60">
            Belum ada potongan. Longgarkan pengaturan deteksi (mis. min. pemain 2) atau tambah manual dari posisi video.
          </p>
        )}
        <ol className="flex flex-col gap-2">
          {segments.map((s, i) => {
            const len = s.endSec - s.startSec;
            const q = segmentQuality(scan, s.startSec, s.endSec);
            const thumb = nearestThumb(scan, (s.startSec + s.endSec) / 2);
            const next = segments[i + 1];
            const canSplit = now > s.startSec + 20 && now < s.endSec - 20;
            return (
              <li key={s.id} className={`rounded-lg border p-3 flex flex-col gap-3 ${s.include ? "border-volt/40 bg-volt/[0.04]" : "border-snow/10 opacity-70"}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 font-bold">
                    <input type="checkbox" checked={s.include} onChange={(e) => patch(s.id, { include: e.target.checked })} />M{i + 1}
                  </label>
                  {thumb !== null && (
                    <button type="button" className="p-0 border-0 bg-transparent" onClick={() => seek(s.startSec)} aria-label={`Putar M${i + 1} dari awal`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- local scan thumbnail served by the dev API */}
                      <img src={jobFileUrl(jobId, `scan/thumbs/t_${String(thumb).padStart(6, "0")}.jpg`, version)} alt="" className="h-14 rounded" />
                    </button>
                  )}
                  <div className="flex items-center gap-1">
                    <TimeField label={`Mulai M${i + 1}`} value={s.startSec} onChange={(v) => patch(s.id, { startSec: v })} />
                    <button type="button" className="btn !px-2 !py-1" title="Mulai = posisi video" onClick={() => patch(s.id, { startSec: now })} disabled={busy}>
                      ⇤
                    </button>
                    <span className="text-snow/40">–</span>
                    <TimeField label={`Selesai M${i + 1}`} value={s.endSec} onChange={(v) => patch(s.id, { endSec: v })} />
                    <button type="button" className="btn !px-2 !py-1" title="Selesai = posisi video" onClick={() => patch(s.id, { endSec: now })} disabled={busy}>
                      ⇥
                    </button>
                  </div>
                  <span className={`text-sm ${len < 20 ? "text-coral-soft" : "text-snow/70"}`}>
                    {len < 20 ? "terlalu pendek" : `${Math.floor(len / 60)} mnt`}
                    {q !== null && ` · ${Math.round(q * 100)}% pemain terlihat`}
                  </span>
                  {s.jobId && <span className="text-xs rounded-full px-2 py-0.5 bg-indigo text-snow">sudah dipotong</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn !py-1" onClick={() => seek(s.startSec)}>
                    ▶ Awal
                  </button>
                  <button type="button" className="btn !py-1" onClick={() => seek(Math.max(s.startSec, s.endSec - 30))}>
                    ▶ Akhir
                  </button>
                  <button
                    type="button"
                    className="btn !py-1"
                    disabled={busy || !canSplit}
                    title={canSplit ? undefined : "Putar video ke tengah potongan ini dulu"}
                    onClick={() =>
                      update([...segments.filter((x) => x.id !== s.id), { ...s, endSec: now, jobId: undefined }, { ...blankSegment(now, s.endSec), players: s.players }])
                    }
                  >
                    Belah di {formatTimecode(now)}
                  </button>
                  {next && (
                    <button
                      type="button"
                      className="btn !py-1"
                      disabled={busy}
                      onClick={() => update([...segments.filter((x) => x.id !== s.id && x.id !== next.id), { ...s, endSec: Math.max(s.endSec, next.endSec), jobId: undefined }])}
                    >
                      Gabung dengan M{i + 2}
                    </button>
                  )}
                  <button type="button" className="btn !py-1" onClick={() => setOpenPlayers(openPlayers === s.id ? null : s.id)}>
                    {openPlayers === s.id ? "Tutup" : "Pemain & skor"}
                    {(s.officialScore || s.players.some(Boolean)) && " ✓"}
                  </button>
                  <button type="button" className="btn btn-danger !py-1" disabled={busy} onClick={() => update(segments.filter((x) => x.id !== s.id))}>
                    Hapus
                  </button>
                </div>
                {openPlayers === s.id && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PLAYER_SLOTS.map((label, j) => (
                      <label key={label} className="flex flex-col gap-1">
                        <span className="text-xs text-snow/60">{label}</span>
                        <input
                          className="field !py-1.5"
                          maxLength={40}
                          value={s.players[j] ?? ""}
                          onChange={(e) => patch(s.id, { players: s.players.map((v, k) => (k === j ? e.target.value : v)) })}
                        />
                      </label>
                    ))}
                    <label className="flex flex-col gap-1 sm:col-span-2">
                      <span className="text-xs text-snow/60">Skor resmi (opsional), mis. 6-4 atau 6-4, 3-6</span>
                      <input
                        className="field font-mono !py-1.5"
                        maxLength={40}
                        value={s.officialScore ?? ""}
                        onChange={(e) => patch(s.id, { officialScore: e.target.value || null })}
                      />
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={busy || invalid.length > 0} onClick={() => { onSave(segments, params, false); setDirty(false); }}>
          Simpan potongan
        </button>
        <button
          type="button"
          className="btn btn-volt"
          disabled={busy || invalid.length > 0 || included.length === 0}
          onClick={() => {
            if (!window.confirm(`Potong dan proses ${included.length} match? Hasil match dari potongan sebelumnya akan dihapus.`)) return;
            onSave(segments, params, true);
            setDirty(false);
          }}
        >
          Potong & proses {included.length} match
        </button>
        {invalid.length > 0 && <span className="text-sm text-coral-soft">Ada potongan kurang dari 20 detik.</span>}
        <span className="text-xs text-snow/50">
          Diproses satu per satu (GPU cuma satu). Perkiraan: ±{Math.max(1, Math.round(included.reduce((a, s) => a + s.endSec - s.startSec, 0) / 120))} menit di GPU.
        </span>
      </div>
    </div>
  );
}
