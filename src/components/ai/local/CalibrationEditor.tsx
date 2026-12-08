"use client";

import { useMemo, useRef, useState } from "react";
import {
  COURT_POINTS,
  MIN_CALIBRATION_POINTS,
  RECOMMENDED_CALIBRATION_POINTS,
  type CalibrationPoint,
} from "@/lib/aiLocal";
import { applyHomography, findHomography, invert3 } from "@/lib/homography";

type Px = [number, number];

/** Court lines drawn over the frame once there are enough points (meters, y 0 = far baseline). */
const COURT_LINES: { a: Px; b: Px; net?: boolean }[] = [
  { a: [0, 0], b: [10, 0] },
  { a: [0, 3.05], b: [10, 3.05] },
  { a: [0, 10], b: [10, 10], net: true },
  { a: [0, 16.95], b: [10, 16.95] },
  { a: [0, 20], b: [10, 20] },
  { a: [0, 0], b: [0, 20] },
  { a: [10, 0], b: [10, 20] },
  { a: [5, 3.05], b: [5, 16.95] },
];

/**
 * Click the court points you can see on the reference frame; drag a dot to fine-tune it.
 * With 4+ points the projected court lines show right away, so a wrong click is easy to spot.
 */
export function CalibrationEditor({
  frameUrl,
  width,
  height,
  initialPoints,
  initialObsTopY,
  saving,
  onSave,
}: {
  frameUrl: string;
  width: number;
  height: number;
  initialPoints: CalibrationPoint[];
  initialObsTopY: number | null;
  saving: boolean;
  onSave: (points: { key: string; px: Px }[], obsBarTopY: number | null) => void;
}) {
  const [points, setPoints] = useState<Record<string, Px>>(() =>
    Object.fromEntries(initialPoints.map((p) => [p.key, p.px])),
  );
  const [active, setActive] = useState<string | null>(
    () => COURT_POINTS.find((p) => !initialPoints.some((ip) => ip.key === p.key))?.key ?? null,
  );
  const [obsTopY, setObsTopY] = useState<number>(initialObsTopY ?? height);
  const [dragging, setDragging] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const placed = COURT_POINTS.filter((p) => points[p.key]);

  const H = useMemo(() => {
    if (placed.length < MIN_CALIBRATION_POINTS) return null;
    return findHomography(
      placed.map((p) => p.m),
      placed.map((p) => points[p.key]),
    );
  }, [placed, points]);

  /** Reprojection error per point in meters (clicked pixel -> court vs. the point's real position). */
  const errors = useMemo(() => {
    if (!H) return {};
    const inv = invert3(H);
    if (!inv) return {};
    const out: Record<string, number> = {};
    for (const p of placed) {
      const c = applyHomography(inv, points[p.key]) ?? applyHomography(inv.map((v) => -v), points[p.key]);
      if (c) out[p.key] = Math.hypot(c[0] - p.m[0], c[1] - p.m[1]);
    }
    return out;
  }, [H, placed, points]);
  const meanError = Object.values(errors).length
    ? Object.values(errors).reduce((s, v) => s + v, 0) / Object.values(errors).length
    : null;

  function toFramePx(e: { clientX: number; clientY: number }): Px | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width;
    const y = ((e.clientY - r.top) / r.height) * height;
    if (x < 0 || y < 0 || x > width || y > height) return null;
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  }

  function place(key: string, px: Px) {
    setPoints((prev) => ({ ...prev, [key]: px }));
  }

  function handleFrameClick(e: React.MouseEvent<SVGSVGElement>) {
    if (dragging || !active) return;
    const px = toFramePx(e);
    if (!px) return;
    place(active, px);
    // Jump to the next point that isn't placed yet
    const idx = COURT_POINTS.findIndex((p) => p.key === active);
    const next = [...COURT_POINTS.slice(idx + 1), ...COURT_POINTS.slice(0, idx)].find((p) => !points[p.key] && p.key !== active);
    setActive(next?.key ?? null);
  }

  function clear(key: string) {
    setPoints((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setActive(key);
  }

  const scale = width / 854; // keeps dots/labels a similar size on any resolution

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4">
        <div className="flex flex-col gap-2 min-w-0">
          <div className="relative w-full rounded-lg overflow-hidden bg-black select-none" style={{ aspectRatio: `${width} / ${height}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local job frame served by the dev API */}
            <img src={frameUrl} alt="Frame referensi rekaman" className="absolute inset-0 w-full h-full" draggable={false} />
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className={`absolute inset-0 w-full h-full ${active ? "cursor-crosshair" : "cursor-default"}`}
              onClick={handleFrameClick}
              onPointerMove={(e) => {
                if (!dragging) return;
                const px = toFramePx(e);
                if (px) place(dragging, px);
              }}
              onPointerUp={() => setTimeout(() => setDragging(null), 0)}
              onPointerLeave={() => setDragging(null)}
              role="img"
              aria-label="Klik untuk menandai titik lapangan"
            >
              {/* Score bar / bottom cut-off */}
              <rect x={0} y={obsTopY} width={width} height={Math.max(0, height - obsTopY)} fill="rgba(229,72,77,0.35)" />
              <line x1={0} x2={width} y1={obsTopY} y2={obsTopY} stroke="#e5484d" strokeWidth={2 * scale} strokeDasharray={`${8 * scale} ${5 * scale}`} />

              {H &&
                COURT_LINES.map((l, i) => {
                  const a = applyHomography(H, l.a);
                  const b = applyHomography(H, l.b);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={i}
                      x1={a[0]}
                      y1={a[1]}
                      x2={b[0]}
                      y2={b[1]}
                      stroke={l.net ? "#ffd43b" : "#6fd39a"}
                      strokeWidth={(l.net ? 3 : 2) * scale}
                      strokeOpacity={0.9}
                    />
                  );
                })}

              {placed.map((p) => {
                const [x, y] = points[p.key];
                const idx = COURT_POINTS.findIndex((c) => c.key === p.key) + 1;
                const isActive = active === p.key;
                return (
                  <g
                    key={p.key}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.target as Element).setPointerCapture?.(e.pointerId);
                      setDragging(p.key);
                      setActive(p.key);
                    }}
                    className="cursor-move"
                  >
                    <circle cx={x} cy={y} r={9 * scale} fill="transparent" />
                    <circle cx={x} cy={y} r={4 * scale} fill={isActive ? "#ffd43b" : "#ff5a3c"} stroke="#fff" strokeWidth={1.5 * scale} />
                    <text x={x + 7 * scale} y={y - 6 * scale} fontSize={12 * scale} fontWeight={700} fill="#fff" stroke="#000" strokeWidth={3 * scale} paintOrder="stroke">
                      {idx}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-snow/60">
              Batas bawah area analisis (geser ke atas kalau ada bar skor OBS / logo di bawah layar). Area merah diabaikan.
            </span>
            <input
              type="range"
              min={Math.round(height * 0.4)}
              max={height}
              value={obsTopY}
              onChange={(e) => setObsTopY(Number(e.target.value))}
              aria-label="Batas bawah area analisis"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm text-snow/70">
            Pilih titik, lalu klik posisinya di gambar. Lewati titik yang tidak terlihat. Minimal {MIN_CALIBRATION_POINTS}, disarankan{" "}
            {RECOMMENDED_CALIBRATION_POINTS}+ yang tersebar (jauh, net, dekat).
          </p>
          <ol className="flex flex-col gap-1">
            {COURT_POINTS.map((p, i) => {
              const px = points[p.key];
              const err = errors[p.key];
              return (
                <li key={p.key}>
                  <div
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                      active === p.key ? "bg-volt text-ink" : px ? "bg-snow/10" : "bg-snow/[0.04] text-snow/70"
                    }`}
                  >
                    <button type="button" className="flex-1 text-left bg-transparent border-0 p-0 text-inherit" onClick={() => setActive(p.key)}>
                      <span className="font-bold mr-1">{i + 1}.</span>
                      {p.label}
                      {px && err !== undefined && (
                        <span className={`ml-1 text-xs ${active === p.key ? "" : err > 0.5 ? "text-coral-soft" : "text-win-soft"}`}>
                          ±{err.toFixed(2)} m
                        </span>
                      )}
                    </button>
                    {px && (
                      <button
                        type="button"
                        onClick={() => clear(p.key)}
                        className="bg-transparent border-0 text-xs underline text-inherit opacity-70 hover:opacity-100"
                        aria-label={`Hapus titik ${p.label}`}
                      >
                        hapus
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-volt"
          disabled={saving || placed.length < MIN_CALIBRATION_POINTS || !H}
          onClick={() =>
            onSave(
              placed.map((p) => ({ key: p.key, px: points[p.key] })),
              obsTopY < height ? obsTopY : null,
            )
          }
        >
          {saving ? "Menyimpan…" : "Simpan kalibrasi"}
        </button>
        <span className="text-sm text-snow/70">
          {placed.length} titik
          {meanError !== null && placed.length > MIN_CALIBRATION_POINTS && (
            <>
              {" "}· selisih rata-rata{" "}
              <b className={meanError > 0.3 ? "text-coral-soft" : "text-win-soft"}>{meanError.toFixed(2)} m</b>
              {meanError > 0.3 && " (cek lagi titik yang merah)"}
            </>
          )}
          {placed.length === MIN_CALIBRATION_POINTS && " · tambah titik lagi supaya selisihnya bisa dicek"}
        </span>
      </div>
    </div>
  );
}
