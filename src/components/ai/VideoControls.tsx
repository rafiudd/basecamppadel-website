"use client";

import { useEffect, useState } from "react";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SEEK_SEC = 5;
const JUMP_SEC = 10;

function seekBy(v: HTMLVideoElement, sec: number) {
  const end = Number.isFinite(v.duration) ? v.duration : Infinity;
  v.currentTime = Math.min(Math.max(0, v.currentTime + sec), end);
}

function setSpeed(v: HTMLVideoElement, rate: number) {
  v.playbackRate = rate;
  v.defaultPlaybackRate = rate; // survives a src change (Tracking ↔ Peta 2D)
}

/**
 * Keyboard shortcuts for a video, YouTube style: ←/→ 5 s, J/L 10 s, Shift+, / Shift+. slower/faster,
 * Space or K play/pause. Put it on an element wrapping the video and its controls: keys work once
 * the video or a control in it has focus, and never while typing in a field.
 */
export function handleVideoKey(e: React.KeyboardEvent, v: HTMLVideoElement | null) {
  if (!v || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const onButton = tag === "BUTTON";
  const found = SPEEDS.findIndex((s) => s >= v.playbackRate - 0.01);
  const speedIndex = found < 0 ? SPEEDS.length - 1 : found;
  switch (e.key) {
    case "ArrowLeft":
      seekBy(v, -SEEK_SEC);
      break;
    case "ArrowRight":
      seekBy(v, SEEK_SEC);
      break;
    case "j":
    case "J":
      seekBy(v, -JUMP_SEC);
      break;
    case "l":
    case "L":
      seekBy(v, JUMP_SEC);
      break;
    case "<":
      setSpeed(v, SPEEDS[Math.max(0, speedIndex - 1)]);
      break;
    case ">":
      setSpeed(v, SPEEDS[Math.min(SPEEDS.length - 1, speedIndex + 1)]);
      break;
    case " ":
    case "k":
    case "K":
      if (onButton && e.key === " ") return; // Space presses the focused button
      if (v.paused) void v.play().catch(() => {});
      else v.pause();
      break;
    default:
      return;
  }
  e.preventDefault(); // also stops the browser's own arrow-key seek on a focused <video>
}

/** −10 / −5 / +5 / +10 s buttons, a speed picker and the shortcut hint, under a video. */
export function VideoControls({
  videoRef,
  className = "",
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  className?: string;
}) {
  const [rate, setRate] = useState(1);

  // Follow the video's own speed (shortcuts, the browser's menu, a new src)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => setRate(v.playbackRate);
    sync();
    v.addEventListener("ratechange", sync);
    v.addEventListener("loadedmetadata", sync);
    return () => {
      v.removeEventListener("ratechange", sync);
      v.removeEventListener("loadedmetadata", sync);
    };
  }, [videoRef]);

  const btn = "h-9 px-3 rounded-full border border-snow/25 bg-transparent text-snow text-sm font-semibold cursor-pointer hover:bg-snow/10";
  const seek = (sec: number) => {
    if (videoRef.current) seekBy(videoRef.current, sec);
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 text-snow ${className}`}>
      <button type="button" className={btn} onClick={() => seek(-JUMP_SEC)} aria-label="Mundur 10 detik">
        −10 dtk
      </button>
      <button type="button" className={btn} onClick={() => seek(-SEEK_SEC)} aria-label="Mundur 5 detik">
        −5 dtk
      </button>
      <button type="button" className={btn} onClick={() => seek(SEEK_SEC)} aria-label="Maju 5 detik">
        +5 dtk
      </button>
      <button type="button" className={btn} onClick={() => seek(JUMP_SEC)} aria-label="Maju 10 detik">
        +10 dtk
      </button>
      <label className="flex items-center gap-1.5 text-sm">
        <span className="text-snow/70">Kecepatan</span>
        <select
          value={rate}
          onChange={(e) => videoRef.current && setSpeed(videoRef.current, Number(e.target.value))}
          className="h-9 rounded-full border border-snow/25 bg-ink text-snow px-2 text-sm cursor-pointer"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
      <span className="text-xs text-snow/50">
        Klik video, lalu: ← → 5 dtk · J L 10 dtk · &lt; &gt; kecepatan · Spasi putar/jeda
      </span>
    </div>
  );
}
