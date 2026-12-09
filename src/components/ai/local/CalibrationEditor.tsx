"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

const MAX_ZOOM = 10;
/** Zoom used when jumping to a point from the list. */
const FOCUS_ZOOM = 4;
/** Pointer movement (screen px) below which a press on the frame counts as a click, not a pan. */
const CLICK_SLOP = 4;
const OBS_DRAG = "__obs";

type View = { z: number; tx: number; ty: number };
type Fit = { w: number; h: number; vw: number; vh: number };

/**
 * Full-screen court calibration: click the visible court points on the reference frame, then
 * fine-tune. Scroll zooms around the cursor, dragging an empty spot pans, dragging a dot moves it,
 * arrow keys nudge the selected dot by 1 px (Shift = 10), and clicking a placed point in the list
 * zooms to it. With 4+ points the projected court lines show right away, so a wrong click is easy to spot.
 */
export function CalibrationEditor({
  frameUrl,
  width,
  height,
  initialPoints,
  initialObsTopY,
  saving,
  onSave,
  onClose,
}: {
  frameUrl: string;
  width: number;
  height: number;
  initialPoints: CalibrationPoint[];
  initialObsTopY: number | null;
  saving: boolean;
  onSave: (points: { key: string; px: Px }[], obsBarTopY: number | null) => void;
  onClose: () => void;
}) {
  const [points, setPoints] = useState<Record<string, Px>>(() =>
    Object.fromEntries(initialPoints.map((p) => [p.key, p.px])),
  );
  const [active, setActive] = useState<string | null>(
    () => COURT_POINTS.find((p) => !initialPoints.some((ip) => ip.key === p.key))?.key ?? null,
  );
  const [obsTopY, setObsTopY] = useState<number>(initialObsTopY ?? height);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [fit, setFit] = useState<Fit>({ w: 0, h: 0, vw: 0, vh: 0 });
  const [view, setView] = useState<View>({ z: 1, tx: 0, ty: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pan = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);

  const placed = COURT_POINTS.filter((p) => points[p.key]);
  const obsMin = Math.round(height * 0.4);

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
  const errorValues = Object.values(errors);
  const meanError = errorValues.length ? errorValues.reduce((s, v) => s + v, 0) / errorValues.length : null;
  const canSave = !saving && placed.length >= MIN_CALIBRATION_POINTS && Boolean(H);

  // ---- view: fit the frame into the screen, zoom & pan -------------------------------------
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width: vw, height: vh } = entry.contentRect;
      const s = Math.min(vw / width, vh / height);
      setFit({ w: width * s, h: height * s, vw, vh });
      setView({ z: 1, tx: (vw - width * s) / 2, ty: (vh - height * s) / 2 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  /** Keeps the zoomed frame covering the screen (centred while it is smaller). */
  const clampView = useCallback(
    (z: number, tx: number, ty: number): View => {
      const sw = fit.w * z;
      const sh = fit.h * z;
      return {
        z,
        tx: sw <= fit.vw ? (fit.vw - sw) / 2 : Math.min(0, Math.max(fit.vw - sw, tx)),
        ty: sh <= fit.vh ? (fit.vh - sh) / 2 : Math.min(0, Math.max(fit.vh - sh, ty)),
      };
    },
    [fit],
  );

  /** Zooms to `z`, keeping the screen point (cx, cy) (viewport px) where it is. */
  const zoomTo = useCallback(
    (z: number, cx: number, cy: number) =>
      setView((v) => {
        const nz = Math.min(MAX_ZOOM, Math.max(1, z));
        const sx = (cx - v.tx) / v.z;
        const sy = (cy - v.ty) / v.z;
        return clampView(nz, cx - sx * nz, cy - sy * nz);
      }),
    [clampView],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        const nz = Math.min(MAX_ZOOM, Math.max(1, v.z * Math.exp(-e.deltaY * 0.0015)));
        const cx = e.clientX - r.left;
        const cy = e.clientY - r.top;
        return clampView(nz, cx - ((cx - v.tx) / v.z) * nz, cy - ((cy - v.ty) / v.z) * nz);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [clampView]);

  /** Centres a frame pixel on screen at (at least) FOCUS_ZOOM. */
  function focus(px: Px) {
    const z = Math.max(view.z, FOCUS_ZOOM);
    const sx = (px[0] / width) * fit.w;
    const sy = (px[1] / height) * fit.h;
    setView(clampView(z, fit.vw / 2 - sx * z, fit.vh / 2 - sy * z));
  }

  // ---- editing ------------------------------------------------------------------------------
  function toFramePx(e: { clientX: number; clientY: number }, allowOutside = false): Px | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width;
    const y = ((e.clientY - r.top) / r.height) * height;
    if (!allowOutside && (x < 0 || y < 0 || x > width || y > height)) return null;
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  }

  function place(key: string, px: Px) {
    setPoints((prev) => ({ ...prev, [key]: px }));
    setDirty(true);
  }

  function clear(key: string) {
    setPoints((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDirty(true);
    setActive(key);
  }

  function placeActiveAt(e: { clientX: number; clientY: number }) {
    if (!active) return;
    const px = toFramePx(e);
    if (!px) return;
    place(active, px);
    // Jump to the next point that isn't placed yet
    const idx = COURT_POINTS.findIndex((p) => p.key === active);
    const next = [...COURT_POINTS.slice(idx + 1), ...COURT_POINTS.slice(0, idx)].find((p) => !points[p.key] && p.key !== active);
    setActive(next?.key ?? null);
  }

  function save() {
    if (!canSave) return;
    onSave(
      placed.map((p) => ({ key: p.key, px: points[p.key] })),
      obsTopY < height ? obsTopY : null,
    );
  }

  const requestClose = useCallback(() => {
    if (dirty && !window.confirm("Tutup tanpa menyimpan? Perubahan titik kalibrasi akan hilang.")) return;
    onClose();
  }, [dirty, onClose]);

  // ---- keyboard, page scroll lock, browser full screen ----------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
        return;
      }
      if (active && points[active] && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const [x, y] = points[active];
        const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
        const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        place(active, [Math.min(width, Math.max(0, x + dx)), Math.min(height, Math.max(0, y + dy))]);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && active && points[active]) {
        e.preventDefault();
        clear(active);
        return;
      }
      if (e.key === "+" || e.key === "=") zoomTo(view.z * 1.5, fit.vw / 2, fit.vh / 2);
      else if (e.key === "-") zoomTo(view.z / 1.5, fit.vw / 2, fit.vh / 2);
      else if (e.key === "0") setView(clampView(1, 0, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Opened by a click, so the browser allows full screen; the overlay already covers the page if not.
    rootRef.current?.requestFullscreen?.().catch(() => {});
    return () => {
      document.body.style.overflow = prev;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  /** Frame px per screen px: keeps dots, labels and lines the same size on screen at any zoom. */
  const u = fit.w ? width / (fit.w * view.z) : 1;

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-[100] flex flex-col bg-ink text-snow" role="dialog" aria-modal="true" aria-label="Kalibrasi lapangan">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-snow/10 px-4 py-2">
        <h2 className="font-bold">Kalibrasi lapangan</h2>
        <p className="text-xs text-snow/60">
          Scroll = zoom · seret area kosong = geser · seret titik = pindah · panah = geser titik 1 px (Shift 10) · Del = hapus titik · Esc = tutup
        </p>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" className="btn px-3 py-1" onClick={() => zoomTo(view.z / 1.5, fit.vw / 2, fit.vh / 2)} aria-label="Perkecil">
              −
            </button>
            <button type="button" className="btn px-3 py-1 font-mono text-xs w-16" onClick={() => setView(clampView(1, 0, 0))} title="Pas layar">
              {Math.round(view.z * 100)}%
            </button>
            <button type="button" className="btn px-3 py-1" onClick={() => zoomTo(view.z * 1.5, fit.vw / 2, fit.vh / 2)} aria-label="Perbesar">
              +
            </button>
          </div>
          <button type="button" className="btn" disabled={saving} onClick={requestClose}>
            Batal
          </button>
          <button type="button" className="btn btn-volt" disabled={!canSave} onClick={save}>
            {saving ? "Menyimpan…" : "Simpan kalibrasi"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div ref={viewportRef} className="relative min-w-0 flex-1 overflow-hidden bg-black">
          <div
            className="absolute left-0 top-0 origin-top-left select-none"
            style={{ width: fit.w, height: fit.h, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- local job frame served by the dev API */}
            <img src={frameUrl} alt="Frame referensi rekaman" className="absolute inset-0 h-full w-full" draggable={false} />
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className={`absolute inset-0 h-full w-full touch-none ${
                dragging ? "cursor-grabbing" : active ? "cursor-crosshair" : "cursor-grab"
              }`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                svgRef.current?.setPointerCapture(e.pointerId);
                pan.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
              }}
              onPointerMove={(e) => {
                if (dragging === OBS_DRAG) {
                  const px = toFramePx(e, true);
                  if (px) {
                    setObsTopY(Math.round(Math.min(height, Math.max(obsMin, px[1]))));
                    setDirty(true);
                  }
                  return;
                }
                if (dragging) {
                  const px = toFramePx(e);
                  if (px) place(dragging, px);
                  return;
                }
                const p = pan.current;
                if (!p) return;
                const dx = e.clientX - p.x;
                const dy = e.clientY - p.y;
                if (!p.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
                p.moved = true;
                setView(clampView(view.z, p.tx + dx, p.ty + dy));
              }}
              onPointerUp={(e) => {
                if (dragging) {
                  setDragging(null);
                  return;
                }
                const p = pan.current;
                pan.current = null;
                if (p && !p.moved) placeActiveAt(e);
              }}
              onPointerCancel={() => {
                pan.current = null;
                setDragging(null);
              }}
              role="img"
              aria-label="Klik untuk menandai titik lapangan"
            >
              {/* Score bar / bottom cut-off, its line can be dragged */}
              <rect x={0} y={obsTopY} width={width} height={Math.max(0, height - obsTopY)} fill="rgba(229,72,77,0.35)" />
              <line x1={0} x2={width} y1={obsTopY} y2={obsTopY} stroke="#e5484d" strokeWidth={2 * u} strokeDasharray={`${8 * u} ${5 * u}`} />
              <rect
                x={0}
                y={obsTopY - 8 * u}
                width={width}
                height={16 * u}
                fill="transparent"
                className="cursor-ns-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  setDragging(OBS_DRAG);
                }}
              >
                <title>Seret untuk mengatur batas bawah area analisis</title>
              </rect>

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
                      strokeWidth={(l.net ? 2 : 1.5) * u}
                      strokeOpacity={0.9}
                      pointerEvents="none"
                    />
                  );
                })}

              {placed.map((p) => {
                const [x, y] = points[p.key];
                const idx = COURT_POINTS.findIndex((c) => c.key === p.key) + 1;
                const isActive = active === p.key;
                const err = errors[p.key];
                return (
                  <g
                    key={p.key}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      svgRef.current?.setPointerCapture(e.pointerId);
                      setDragging(p.key);
                      setActive(p.key);
                    }}
                    className="cursor-move"
                  >
                    <circle cx={x} cy={y} r={12 * u} fill="transparent" />
                    {isActive && (
                      <>
                        <circle cx={x} cy={y} r={10 * u} fill="none" stroke="#ffd43b" strokeWidth={1.5 * u} />
                        <line x1={x - 16 * u} x2={x - 5 * u} y1={y} y2={y} stroke="#ffd43b" strokeWidth={u} />
                        <line x1={x + 5 * u} x2={x + 16 * u} y1={y} y2={y} stroke="#ffd43b" strokeWidth={u} />
                        <line x1={x} x2={x} y1={y - 16 * u} y2={y - 5 * u} stroke="#ffd43b" strokeWidth={u} />
                        <line x1={x} x2={x} y1={y + 5 * u} y2={y + 16 * u} stroke="#ffd43b" strokeWidth={u} />
                      </>
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={3.5 * u}
                      fill={isActive ? "#ffd43b" : err !== undefined && err > 0.5 ? "#ff5a3c" : "#6fd39a"}
                      stroke="#000"
                      strokeWidth={u}
                    />
                    <text
                      x={x + 9 * u}
                      y={y - 8 * u}
                      fontSize={14 * u}
                      fontWeight={700}
                      fill="#fff"
                      stroke="#000"
                      strokeWidth={3 * u}
                      paintOrder="stroke"
                    >
                      {idx}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-snow/10 p-4">
          <p className="text-sm text-snow/70">
            Pilih titik, lalu klik posisinya di gambar. Lewati titik yang tidak terlihat. Minimal {MIN_CALIBRATION_POINTS}, disarankan{" "}
            {RECOMMENDED_CALIBRATION_POINTS}+ yang tersebar (jauh, net, dekat). Klik titik yang sudah ditandai untuk zoom ke sana.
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
                    <button
                      type="button"
                      className="flex-1 border-0 bg-transparent p-0 text-left text-inherit"
                      onClick={() => {
                        setActive(p.key);
                        if (px) focus(px);
                      }}
                    >
                      <span className="mr-1 font-bold">{i + 1}.</span>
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
                        className="border-0 bg-transparent text-xs text-inherit underline opacity-70 hover:opacity-100"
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

          <label className="flex flex-col gap-1">
            <span className="text-xs text-snow/60">
              Batas bawah area analisis: geser ke atas kalau ada bar skor OBS / logo di bawah layar (garis merah di gambar juga bisa diseret). Area
              merah diabaikan.
            </span>
            <input
              type="range"
              min={obsMin}
              max={height}
              value={obsTopY}
              onChange={(e) => {
                setObsTopY(Number(e.target.value));
                setDirty(true);
              }}
              aria-label="Batas bawah area analisis"
            />
          </label>

          <p className="text-sm text-snow/70">
            {placed.length} titik
            {meanError !== null && placed.length > MIN_CALIBRATION_POINTS && (
              <>
                {" "}
                · selisih rata-rata <b className={meanError > 0.3 ? "text-coral-soft" : "text-win-soft"}>{meanError.toFixed(2)} m</b>
                {meanError > 0.3 && " (cek lagi titik yang merah)"}
              </>
            )}
            {placed.length === MIN_CALIBRATION_POINTS && " · tambah titik lagi supaya selisihnya bisa dicek"}
          </p>
        </aside>
      </div>
    </div>,
    document.body,
  );
}
