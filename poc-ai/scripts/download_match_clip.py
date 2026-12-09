#!/usr/bin/env python3
"""
Downloads and isolates strictly ONE single match from YouTube stream `BMZvTDYtdYs`
("Basecamp Padel Battle At Padel Hubz C2"):
- Match window: 29:50 (1790s) -> 39:45 (2385s) [~9m 55s complete Battle match]
- Also cuts a 45-second high-action multi-rally benchmark slice (e.g., 35:45 -> 36:30)
  for unthrottled 30fps `OmarhAhmed/ai-padel-coach` accuracy & CPU timing evaluation,
  while keeping the full 9m55s single match for end-to-end match analytics & UI playback.
- Generates a coordinate-grid reference frame for exact 12-point court homography calibration.

Job mode (`--job poc-ai/jobs/<id>`): cuts the match window given in job.json from a YouTube URL or a
local video file into `<job>/raw/match.mp4` and saves a reference frame for the calibration editor.
"""
import argparse
import json
import subprocess
import sys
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
    # yt-dlp as a module of the running Python (works in the venv on Windows and Linux).
    ytdlp_cmd = [sys.executable, "-m", "yt_dlp"]

    # Fetch direct stream URLs for video (fmt 135 = 854x480@30fps H.264) and audio (fmt 140 = m4a)
    v_url = subprocess.run(
        [*ytdlp_cmd, "-g", "-f", "135/bestvideo[ext=mp4]", YT_URL],
        capture_output=True, text=True, check=True,
    ).stdout.strip().splitlines()[0]
    a_url = subprocess.run(
        [*ytdlp_cmd, "-g", "-f", "140/bestaudio[ext=m4a]", YT_URL],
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


def run_ffmpeg_with_progress(cmd: list[str], duration_sec: float, label: str) -> None:
    """Runs ffmpeg (output file last in `cmd`) and prints `Progress:` lines with its speed vs real time."""
    proc = subprocess.Popen([*cmd[:-1], "-progress", "pipe:1", "-nostats", cmd[-1]], stdout=subprocess.PIPE, text=True)
    assert proc.stdout is not None
    speed, last = "", -1.0
    for line in proc.stdout:
        key, _, val = line.strip().partition("=")
        if key == "speed":
            speed = val.strip()
        elif key == "out_time_us" and val.isdigit():
            pct = min(99.0, int(val) / 1e6 / max(duration_sec, 1e-6) * 100.0)
            if pct - last >= 1.0:
                last = pct
                print(f"Progress: {int(pct)}/100 ({pct:.1f}%) | {label} {speed}".rstrip(), flush=True)
    if proc.wait() != 0:
        raise subprocess.CalledProcessError(proc.returncode, cmd)


def save_ref_frame(video: Path, out_jpg: Path, at_sec: float, size: tuple[int, int]) -> float:
    """Writes one frame (resized to the analysis size) for the calibration editor; returns its time."""
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    cap.set(cv2.CAP_PROP_POS_FRAMES, int(fps * at_sec))
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError("Frame referensi tidak bisa dibaca dari video.")
    if (frame.shape[1], frame.shape[0]) != size:
        frame = cv2.resize(frame, size, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(out_jpg), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
    return at_sec


def keep_calibration_valid(job: dict, P, new_size: tuple[int, int]) -> None:
    """Scales saved calibration points when this prepare changes the analysis frame size."""
    from job_common import read_json, rescale_calibration_points, write_json

    if not P.clip_info.exists():
        return
    old = read_json(P.clip_info)
    if rescale_calibration_points(job, (int(old.get("width") or 0), int(old.get("height") or 0)), new_size):
        write_json(P.job_json, job)
        print(f"Titik kalibrasi diskalakan dari {old['width']}x{old['height']} ke {new_size[0]}x{new_size[1]}", flush=True)


def run_live_job(job: dict, P) -> None:
    """Full live: download the whole VOD (YouTube) or use a local file in place, then save the
    calibration frame. Matches are found later by scan_live_matches.py and cut per match."""
    from job_common import (
        analysis_max_height, analysis_size, download_max_height, job_video_path, probe_video, read_json, write_json,
        yt_format, yt_format_sort,
    )

    max_h = analysis_max_height(job)
    dl_h = download_max_height(job)
    source = job["source"]
    old_info = read_json(P.clip_info) if P.clip_info.exists() else {}
    have = P.clip.exists() and dl_h in (old_info.get("download_max_height"), old_info.get("source_height"))
    if source["type"] == "youtube" and have:
        # Same resolution already downloaded (e.g. only the analysis size changed): don't fetch 2 GB again
        print(f"Video {old_info.get('source_width')}x{old_info.get('source_height')} sudah ada, tidak diunduh ulang.", flush=True)
    elif source["type"] == "youtube":
        import yt_dlp

        with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True}) as ydl:
            meta = ydl.extract_info(source["url"], download=False)
        if meta.get("is_live"):
            raise RuntimeError("Live masih berlangsung. Tunggu sampai streaming selesai dan jadi video (VOD).")
        print(f"Video: {meta.get('title')} · durasi {meta.get('duration_string')}", flush=True)

        state = {"files": 0, "last": -1.0}

        def hook(d: dict) -> None:
            # Video first (0-92%), then audio (92-100%)
            if d["status"] == "finished":
                state["files"] += 1
                return
            if d["status"] != "downloading":
                return
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            if not total:
                return
            frac = d.get("downloaded_bytes", 0) / total
            pct = frac * 92.0 if state["files"] == 0 else 92.0 + frac * 8.0
            if pct - state["last"] >= 1.0:
                state["last"] = pct
                print(f"Progress: {int(pct)}/100 ({pct:.1f}%) | unduh {d.get('_speed_str', '').strip()}", flush=True)

        out_tmpl = str(P.raw / "live_download.%(ext)s")
        opts = {
            "format": yt_format(dl_h),
            "format_sort": yt_format_sort(dl_h),
            "outtmpl": out_tmpl,
            "merge_output_format": "mp4",
            "ffmpeg_location": imageio_ffmpeg.get_ffmpeg_exe(),
            "progress_hooks": [hook],
            "quiet": True,
            "noprogress": True,
            "overwrites": True,
            "continuedl": True,
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.download([source["url"]])
        downloaded = sorted(P.raw.glob("live_download.*"), key=lambda f: f.stat().st_size, reverse=True)
        downloaded = [f for f in downloaded if f.suffix.lower() in (".mp4", ".mkv", ".webm")]
        if not downloaded:
            raise RuntimeError("yt-dlp selesai tapi file video tidak ditemukan.")
        P.clip.unlink(missing_ok=True)
        downloaded[0].replace(P.clip)
        for leftover in P.raw.glob("live_download.*"):
            leftover.unlink(missing_ok=True)
    elif source["type"] == "file":
        if not Path(source["path"]).exists():
            raise FileNotFoundError(f"File video tidak ditemukan: {source['path']}")
        print(f"Memakai file lokal {source['path']} (tidak disalin)", flush=True)
    else:
        raise ValueError(f"Sumber video tidak dikenal: {source['type']}")

    video = job_video_path(job, P)
    info = probe_video(video)
    w, h = analysis_size(info["width"], info["height"], max_h)
    keep_calibration_valid(job, P, (w, h))
    ref_sec = save_ref_frame(video, P.ref_frame, min(600.0, max(1.0, info["duration_sec"] * 0.25)), (w, h))
    clip_info = {
        "fps": round(info["fps"], 3),
        "width": w,
        "height": h,
        "source_width": info["width"],
        "source_height": info["height"],
        **({"download_max_height": dl_h} if source["type"] == "youtube" else {}),
        "total_frames": info["total_frames"],
        "duration_sec": round(info["duration_sec"], 2),
        "size_mb": round(video.stat().st_size / (1024 * 1024), 2),
        "ref_frame_sec": ref_sec,
    }
    write_json(P.clip_info, clip_info)
    print(f"Video sumber {info['width']}x{info['height']}, dianalisis di {w}x{h}", flush=True)
    print("Progress: 100/100 (100.0%)", flush=True)
    print(json.dumps(clip_info, indent=2), flush=True)


def run_job(job_dir: str) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from job_common import (
        analysis_max_height, analysis_size, download_max_height, h264_args, load_job, probe_video, write_json, yt_format,
        yt_format_sort,
    )

    job, P = load_job(job_dir)
    P.raw.mkdir(parents=True, exist_ok=True)
    if job.get("mode") == "live":
        run_live_job(job, P)
        return
    ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()

    start = float(job["startSec"])
    end = float(job["endSec"])
    if end <= start:
        raise ValueError("Menit selesai harus setelah menit mulai.")
    duration = end - start
    max_h = analysis_max_height(job)
    source = job["source"]

    inputs: list[str] = []
    source_size: tuple[int, int] | None = None
    if source["type"] == "youtube":
        # yt-dlp as a module of the venv's own Python, so it works on Windows and Linux alike.
        def ytdlp_print(fmt: str, template: str, sort: list[str] | None = None) -> str:
            out = subprocess.run(
                [sys.executable, "-m", "yt_dlp", "-f", fmt, *(["-S", ",".join(sort)] if sort else []), "-O", template, source["url"]],
                capture_output=True, text=True,
            )
            if out.returncode != 0:
                raise RuntimeError(f"yt-dlp gagal: {out.stderr.strip()[-600:]}")
            return out.stdout.strip().splitlines()[0]

        dl_h = download_max_height(job)
        size, v_url = ytdlp_print(yt_format(dl_h, audio=False), "%(width)sx%(height)s %(url)s", yt_format_sort(dl_h)).split(" ", 1)
        sw, _, sh = size.partition("x")
        source_size = (int(sw), int(sh)) if sw.isdigit() and sh.isdigit() else None
        try:
            a_url = ytdlp_print("bestaudio[ext=m4a]/bestaudio", "%(url)s")
        except RuntimeError:
            a_url = None
        print(f"Stream video {size} ditemukan, memotong {start:.0f}s..{end:.0f}s ({duration:.0f}s)", flush=True)
        inputs += ["-ss", str(start), "-t", str(duration), "-i", v_url]
        if a_url:
            inputs += ["-ss", str(start), "-t", str(duration), "-i", a_url]
        maps = ["-map", "0:v:0"] + (["-map", "1:a:0?"] if a_url else [])
    elif source["type"] == "file":
        src_path = Path(source["path"])
        if not src_path.exists():
            raise FileNotFoundError(f"File video tidak ditemukan: {src_path}")
        print(f"Memotong file lokal {src_path} {start:.0f}s..{end:.0f}s ({duration:.0f}s)", flush=True)
        inputs += ["-ss", str(start), "-t", str(duration), "-i", str(src_path)]
        maps = ["-map", "0:v:0", "-map", "0:a:0?"]
        # Exact size (not `-2`), identical to the live scan's frame size, so calibration points
        # copied from a full-live job stay valid on this cut.
        src_info = probe_video(src_path)
        source_size = (src_info["width"], src_info["height"])
        size_w, size_h = analysis_size(src_info["width"], src_info["height"], max_h)
    else:
        raise ValueError(f"Sumber video tidak dikenal: {source['type']}")

    # Scale to the analysis size (native up to `maxHeight`; a no-op when the source already fits)
    scale = f"scale={size_w}:{size_h}" if source["type"] == "file" else f"scale=-2:'min({max_h},ih)'"
    run_ffmpeg_with_progress(
        [
            ffmpeg_bin, "-y", *inputs, *maps,
            "-vf", scale,
            *h264_args(20),
            "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart",
            str(P.clip),
        ],
        duration,
        "potong",
    )

    cap = cv2.VideoCapture(str(P.clip))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    keep_calibration_valid(job, P, (w, h))
    ref_sec = save_ref_frame(P.clip, P.ref_frame, min(30.0, max(1.0, (total_frames / fps) / 3.0)), (w, h))

    info = {
        "fps": round(fps, 3),
        "width": w,
        "height": h,
        **({"source_width": source_size[0], "source_height": source_size[1]} if source_size else {}),
        "total_frames": total_frames,
        "duration_sec": round(total_frames / fps, 2),
        "size_mb": round(P.clip.stat().st_size / (1024 * 1024), 2),
        "ref_frame_sec": ref_sec,
    }
    write_json(P.clip_info, info)
    print(json.dumps(info, indent=2), flush=True)


def set_ref_frame(job_dir: str, at_sec: float) -> None:
    """Saves the calibration frame again at another time of the job's video (the studio's frame
    slider, e.g. when the default time lands on a title card). Calibration points stay valid: the
    camera doesn't move."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from job_common import job_video_path, load_job, read_json, write_json

    job, P = load_job(job_dir)
    info = read_json(P.clip_info)
    at = min(max(0.0, at_sec), max(0.0, float(info["duration_sec"]) - 0.5))
    info["ref_frame_sec"] = round(save_ref_frame(job_video_path(job, P), P.ref_frame, at, (int(info["width"]), int(info["height"]))), 2)
    write_json(P.clip_info, info)
    print(f"Frame referensi disimpan dari detik {info['ref_frame_sec']}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", help="Job folder (poc-ai/jobs/<id>); omit to rerun the original PoC clip")
    parser.add_argument("--ref-frame", type=float, metavar="SEC", help="With --job: only save the calibration frame at SEC")
    args = parser.parse_args()
    if args.job and args.ref_frame is not None:
        set_ref_frame(args.job, args.ref_frame)
    elif args.job:
        run_job(args.job)
    else:
        main()
