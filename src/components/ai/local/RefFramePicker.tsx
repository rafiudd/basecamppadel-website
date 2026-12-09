"use client";

import { useRef, useState } from "react";
import { formatTimecode } from "@/lib/aiLocal";
import { jobFileUrl } from "./api";

/**
 * Picks which moment of the job's video the calibration editor shows: a slider scrubs a preview of
 * the video, and "Pakai frame ini" saves that frame as raw/frame.jpg. For when the default frame is a
 * title card, replay or close-up and the court lines can't be seen.
 */
export function RefFramePicker({
  jobId,
  durationSec,
  currentSec,
  width,
  height,
  busy,
  onPick,
}: {
  jobId: string;
  durationSec: number;
  /** Second the current frame was taken from (unknown for older jobs). */
  currentSec: number | null;
  width: number;
  height: number;
  busy: boolean;
  /** Resolves false when saving failed (the panel shows the error); the picker then stays open. */
  onPick: (sec: number) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [sec, setSec] = useState(Math.round(currentSec ?? 0));
  const videoRef = useRef<HTMLVideoElement>(null);
  const max = Math.max(0, Math.floor(durationSec - 1));

  function seek(to: number) {
    const v = Math.min(max, Math.max(0, Math.round(to)));
    setSec(v);
    if (videoRef.current) videoRef.current.currentTime = v;
  }

  if (!open) {
    return (
      <p className="text-sm text-snow/70">
        Frame dari menit <span className="font-mono">{currentSec != null ? formatTimecode(currentSec) : "?"}</span>. Lapangan tidak
        terlihat jelas?{" "}
        <button type="button" className="p-0 border-0 bg-transparent text-volt underline" disabled={busy} onClick={() => setOpen(true)}>
          Pilih frame lain
        </button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-snow/15 p-3">
      <p className="text-sm text-snow/70">Geser ke saat lapangan terlihat penuh dari kamera utama (bukan judul, replay, atau close-up).</p>
      <video
        ref={videoRef}
        src={jobFileUrl(jobId, "video")}
        muted
        playsInline
        preload="auto"
        className="w-full rounded-lg bg-black"
        style={{ aspectRatio: `${width} / ${height}` }}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = sec;
        }}
      />
      <input
        type="range"
        min={0}
        max={max}
        step={1}
        value={sec}
        onChange={(e) => seek(Number(e.target.value))}
        className="w-full accent-volt"
        aria-label="Detik video untuk frame kalibrasi"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {[-10, -1, 1, 10].map((d) => (
            <button key={d} type="button" className="btn px-2 py-1 text-xs" onClick={() => seek(sec + d)}>
              {d > 0 ? `+${d}` : d} dtk
            </button>
          ))}
          <span className="ml-2 font-mono text-sm">
            {formatTimecode(sec)} / {formatTimecode(durationSec)}
          </span>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => setOpen(false)}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn-volt"
            disabled={busy}
            onClick={() => {
              void onPick(sec).then((ok) => ok && setOpen(false));
            }}
          >
            {busy ? "Menyimpan…" : "Pakai frame ini"}
          </button>
        </div>
      </div>
    </div>
  );
}
