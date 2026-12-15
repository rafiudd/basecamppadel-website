"use client";

import { useEffect, useRef } from "react";
import type { AiHeatSpot } from "@/lib/basecampAi";

/**
 * Multi-stop activity colormap matching `docs/AI_SUM/2.webp`:
 *   0.00 -> deep court navy (#153B63)
 *   0.25 -> emerald green   (#22C55E)
 *   0.62 -> golden yellow   (#FACC15)
 *   0.92 -> vivid red       (#EF4444)
 */
function sampleHeatColor(val: number): [number, number, number] {
  const base: [number, number, number] = [21, 59, 99]; // #153B63
  if (val <= 0.04) return base;

  const stops: [number, [number, number, number]][] = [
    [0.04, [21, 59, 99]],
    [0.24, [30, 158, 96]],
    [0.46, [46, 204, 113]],
    [0.70, [246, 201, 28]],
    [0.92, [239, 68, 68]],
    [1.0, [220, 38, 38]],
  ];

  const clamped = Math.min(1, Math.max(0, val));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped <= t1) {
      const f = (clamped - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function synthesizeGridFromSpots(spots: AiHeatSpot[], rows = 48, cols = 24): number[][] {
  const raw: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  if (!spots.length) return raw;

  let peak = 0;
  for (let r = 0; r < rows; r++) {
    const yPct = ((r + 0.5) / rows) * 100;
    for (let c = 0; c < cols; c++) {
      const xPct = ((c + 0.5) / cols) * 100;
      let sum = 0;
      for (const s of spots) {
        const dx = (xPct - s.x) / 14.5;
        const dy = (yPct - s.y) / 9.0;
        sum += s.weight * Math.exp(-0.5 * (dx * dx + dy * dy));
      }
      raw[r][c] = sum;
      if (sum > peak) peak = sum;
    }
  }

  if (peak <= 1e-6) return raw;
  return raw.map((row) => row.map((v) => Math.round(Math.pow(Math.min(1, v / peak), 0.9) * 100)));
}

function bilinearSample(grid: number[][], u: number, v: number): number {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (!rows || !cols) return 0;

  const gx = Math.min(cols - 1, Math.max(0, u * (cols - 1)));
  const gy = Math.min(rows - 1, Math.max(0, v * (rows - 1)));
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;

  const top = grid[y0][x0] * (1 - fx) + grid[y0][x1] * fx;
  const bot = grid[y1][x0] * (1 - fx) + grid[y1][x1] * fx;
  return (top * (1 - fy) + bot * fy) / 100;
}

/**
 * Full vertical Padel court (`1:2` aspect) with smooth KDE Gaussian heatmap and crisp white court
 * markings rendered on top, matching `docs/AI_SUM/2.webp`.
 */
export function CourtHeatmapCanvas({
  grid,
  spots,
  width = 180,
  height = 360,
  className = "",
  ariaLabel = "Court activity heatmap",
}: {
  grid?: number[][];
  spots: AiHeatSpot[];
  width?: number;
  height?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const W = Math.round(width * dpr);
    const H = Math.round(height * dpr);
    canvas.width = W;
    canvas.height = H;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const activeGrid = grid && grid.length > 0 ? grid : synthesizeGridFromSpots(spots);
    const img = ctx.createImageData(W, H);
    const data = img.data;

    for (let py = 0; py < H; py++) {
      const v = py / Math.max(1, H - 1);
      for (let px = 0; px < W; px++) {
        const u = px / Math.max(1, W - 1);
        const val = bilinearSample(activeGrid, u, v);
        const [r, g, b] = sampleHeatColor(val);
        const idx = (py * W + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw crisp white Padel court lines ON TOP of the heatmap (matching 2.webp)
    const lineColor = "rgba(232, 240, 248, 0.92)";
    ctx.strokeStyle = lineColor;

    // 1. Service lines at 15% and 85% of court length (3 m from each back glass on a 20 m court)
    const topSrvY = Math.round(H * 0.15) + 0.5;
    const botSrvY = Math.round(H * 0.85) + 0.5;
    ctx.lineWidth = Math.max(1, 1.4 * dpr);
    ctx.beginPath();
    ctx.moveTo(0, topSrvY);
    ctx.lineTo(W, topSrvY);
    ctx.moveTo(0, botSrvY);
    ctx.lineTo(W, botSrvY);
    // Center service line (between both service lines)
    const midX = Math.round(W * 0.5) + 0.5;
    ctx.moveTo(midX, topSrvY);
    ctx.lineTo(midX, botSrvY);
    ctx.stroke();

    // 2. Center net line (slightly thicker)
    const netY = Math.round(H * 0.5);
    ctx.lineWidth = Math.max(2, 2.4 * dpr);
    ctx.strokeStyle = "rgba(245, 249, 255, 0.96)";
    ctx.beginPath();
    ctx.moveTo(0, netY);
    ctx.lineTo(W, netY);
    ctx.stroke();

    // 3. Outer court perimeter border
    const bw = Math.max(2, 2.2 * dpr);
    ctx.lineWidth = bw;
    ctx.strokeStyle = lineColor;
    ctx.strokeRect(bw / 2, bw / 2, W - bw, H - bw);
  }, [grid, spots, width, height]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={ariaLabel}
      style={{ width, height }}
      className={`block max-w-full h-auto ${className}`}
    />
  );
}

export function HeatmapActivityLegend({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`flex items-center justify-center gap-2 ${compact ? "text-[11px]" : "text-xs"} text-[#B4BCC8]`}>
      <span>Low activity</span>
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <span className="w-5 h-2 rounded-full bg-[#153B63] border border-white/15" />
        <span className="w-5 h-2 rounded-full bg-[#22C55E]" />
        <span className="w-5 h-2 rounded-full bg-[#FACC15]" />
        <span className="w-5 h-2 rounded-full bg-[#EF4444]" />
      </span>
      <span>High activity</span>
    </div>
  );
}
