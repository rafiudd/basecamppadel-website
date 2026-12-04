#!/usr/bin/env python3
"""
Inspects Basecamp Padel YouTube stream `BMZvTDYtdYs` ("Basecamp Padel Battle At Padel Hubz C2")
and samples keyframes every few minutes using HTTP range requests via imageio-ffmpeg
to identify the exact start & end timestamps, scoreboard, and players of ONE complete match.
"""
import json
import subprocess
from pathlib import Path
import imageio_ffmpeg

YT_URL = "https://www.youtube.com/watch?v=BMZvTDYtdYs"
V_YTDLP = Path("poc-ai/.venv/bin/yt-dlp")
OUT_DIR = Path("poc-ai/outputs/keyframes_scan")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
    print("Using ffmpeg:", ffmpeg_bin)

    res = subprocess.run(
        [str(V_YTDLP), "-J", YT_URL],
        capture_output=True,
        text=True,
        check=True,
    )
    info = json.loads(res.stdout)
    duration = int(info.get("duration") or 0)
    print("Title:", info.get("title"))
    print("Upload date:", info.get("upload_date"))
    print("Duration (s):", duration, "->", info.get("duration_string"))
    print("Chapters:", info.get("chapters"))

    fmts = [
        f
        for f in info.get("formats", [])
        if f.get("vcodec") not in (None, "none") and f.get("protocol") in ("https", "http")
    ]
    for f in fmts:
        print(
            f"fmt={f.get('format_id')} ext={f.get('ext')} {f.get('width')}x{f.get('height')}@{f.get('fps')} "
            f"vcodec={f.get('vcodec')} acodec={f.get('acodec')} size={f.get('filesize') or f.get('filesize_approx')}"
        )

    # Save concise metadata
    meta_out = {
        "id": info.get("id"),
        "title": info.get("title"),
        "upload_date": info.get("upload_date"),
        "duration": duration,
        "duration_string": info.get("duration_string"),
        "channel": info.get("channel"),
        "webpage_url": info.get("webpage_url"),
    }
    Path("poc-ai/outputs/youtube_meta.json").write_text(json.dumps(meta_out, indent=2) + "\n")

    # Get direct 720p (or 480p) stream URL for fast HTTP range keyframe sampling
    url_res = subprocess.run(
        [str(V_YTDLP), "-g", "-f", "bestvideo[height<=720][protocol^=http]/best[height<=720]", YT_URL],
        capture_output=True,
        text=True,
        check=True,
    )
    stream_url = url_res.stdout.strip().splitlines()[0]

    # Sample keyframes every 180s for the first 36 minutes to spot Match 1 start & end
    sample_secs = list(range(60, min(duration, 2400), 180))
    for sec in sample_secs:
        mm, ss = divmod(sec, 60)
        out_jpg = OUT_DIR / f"t_{sec:04d}s_{mm:02d}m{ss:02d}s.jpg"
        if out_jpg.exists():
            continue
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-ss",
                str(sec),
                "-i",
                stream_url,
                "-frames:v",
                "1",
                "-q:v",
                "3",
                str(out_jpg),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        print("Sampled:", out_jpg.name, "exists=", out_jpg.exists())


if __name__ == "__main__":
    main()
