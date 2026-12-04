#!/usr/bin/env python3
"""
Downloads and isolates strictly ONE single match from YouTube stream `BMZvTDYtdYs`
("Basecamp Padel Battle At Padel Hubz C2"):
- Match window: 29:50 (1790s) -> 39:45 (2385s) [~9m 55s complete Battle match]
- Also cuts a 45-second high-action multi-rally benchmark slice (e.g., 35:45 -> 36:30)
  for unthrottled 30fps `OmarhAhmed/ai-padel-coach` accuracy & CPU timing evaluation,
  while keeping the full 9m55s single match for end-to-end match analytics & UI playback.
- Generates a coordinate-grid reference frame for exact 12-point court homography calibration.
"""
import json
import subprocess
from pathlib import Path
import cv2
import imageio_ffmpeg

YT_URL = "https://www.youtube.com/watch?v=BMZvTDYtdYs"
MATCH_START_SEC = 1790  # 29:50
MATCH_END_SEC = 2385    # 39:45 (duration = 595s = 9m 55s, strictly 1 complete match)

# 45-second active rally benchmark segment inside that same match (offset 355s..400s -> 35:45..36:30)
BENCH_OFFSET_SEC = 355
BENCH_DURATION_SEC = 45

RAW_DIR = Path("poc-ai/raw_videos")
OUT_DIR = Path("poc-ai/outputs")


def draw_calibration_grid(frame, out_path: Path):
    h, w = frame.shape[:2]
    vis = frame.copy()
    for x in range(0, w, 50):
        color = (0, 255, 255) if x % 100 == 0 else (120, 120, 120)
        cv2.line(vis, (x, 0), (x, h), color, 1)
        if x % 100 == 0:
            cv2.putText(vis, str(x), (x + 2, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 255), 1)
    for y in range(0, h, 50):
        color = (0, 255, 255) if y % 100 == 0 else (120, 120, 120)
        cv2.line(vis, (0, y), (w, y), color, 1)
        if y % 100 == 0:
            cv2.putText(vis, str(y), (4, y - 3), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 255), 1)
    cv2.imwrite(str(out_path), vis)


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
    ytdlp_bin = "poc-ai/.venv/bin/yt-dlp"

    # Fetch direct stream URLs for video (fmt 135 = 854x480@30fps H.264) and audio (fmt 140 = m4a)
    v_url = subprocess.run(
        [ytdlp_bin, "-g", "-f", "135/bestvideo[ext=mp4]", YT_URL],
        capture_output=True, text=True, check=True,
    ).stdout.strip().splitlines()[0]
    a_url = subprocess.run(
        [ytdlp_bin, "-g", "-f", "140/bestaudio[ext=m4a]", YT_URL],
        capture_output=True, text=True, check=True,
    ).stdout.strip().splitlines()[0]

    full_match_mp4 = RAW_DIR / "single_match_full.mp4"
    duration = MATCH_END_SEC - MATCH_START_SEC
    print(f"Downloading strictly 1 match ({MATCH_START_SEC}s..{MATCH_END_SEC}s = {duration}s) -> {full_match_mp4}")

    subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-ss", str(MATCH_START_SEC),
            "-t", str(duration),
            "-i", v_url,
            "-ss", str(MATCH_START_SEC),
            "-t", str(duration),
            "-i", a_url,
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "96k",
            "-movflags", "+faststart",
            str(full_match_mp4),
        ],
        check=True,
    )

    bench_mp4 = RAW_DIR / "single_match_bench_45s.mp4"
    subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-ss", str(BENCH_OFFSET_SEC),
            "-t", str(BENCH_DURATION_SEC),
            "-i", str(full_match_mp4),
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "21",
            "-pix_fmt", "yuv420p",
            "-an",
            str(bench_mp4),
        ],
        check=True,
    )

    cap = cv2.VideoCapture(str(full_match_mp4))
    fps = cap.get(cv2.CAP_PROP_FPS)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.set(cv2.CAP_PROP_POS_FRAMES, int(fps * 30))
    ok, frame = cap.read()
    cap.release()
    if ok:
        draw_calibration_grid(frame, OUT_DIR / "court_calibration_grid.jpg")

    info = {
        "youtube_url": YT_URL,
        "youtube_title": "Basecamp Padel Battle At Padel Hubz C2",
        "upload_date": "2026-11-14",
        "venue": "Padel Hubz",
        "court": "Court 2",
        "match_stream_start_sec": MATCH_START_SEC,
        "match_stream_end_sec": MATCH_END_SEC,
        "match_duration_sec": round(total_frames / fps, 2) if fps else duration,
        "resolution": f"{w}x{h}",
        "fps": round(fps, 2),
        "total_frames": total_frames,
        "full_match_path": str(full_match_mp4),
        "full_match_size_mb": round(full_match_mp4.stat().st_size / (1024 * 1024), 2),
        "bench_clip_path": str(bench_mp4),
        "bench_offset_sec": BENCH_OFFSET_SEC,
        "bench_duration_sec": BENCH_DURATION_SEC,
    }
    (OUT_DIR / "match_clip_info.json").write_text(json.dumps(info, indent=2) + "\n")
    print(json.dumps(info, indent=2))


if __name__ == "__main__":
    main()
