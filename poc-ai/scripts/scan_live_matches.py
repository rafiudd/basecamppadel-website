#!/usr/bin/env python3
"""
Scans a FULL live recording to find where the matches are (`--job poc-ai/jobs/<live id>`).

Every `scanStepSec` seconds (default 2 s) one frame is decoded and run through the same two-stage
YOLOv8n-Pose detector as the match tracker (with this job's calibration geometry), counting the
players standing on each half of the court. A match looks like "2 players near + 2 players far for
minutes on end"; breaks and line-up changes look like empty or half-empty courts.

This script only MEASURES. It writes per-sample counts to `<job>/scan.json` (plus one thumbnail a
minute in `<job>/scan/thumbs/`); turning the samples into match segments happens in the website
(`detectLiveSegments` in src/lib/aiLocal.ts), so the admin can tune the thresholds and review the
cut without scanning again.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_padel_coach_poc as tracker  # noqa: E402
from job_common import ensure_pose_model, job_video_path, load_job, pick_device, read_json, write_json  # noqa: E402

THUMB_EVERY_SEC = 60


def main(job_dir: str) -> None:
    job, P = load_job(job_dir)
    if not P.calibration.exists():
        raise FileNotFoundError("Kalibrasi belum disimpan. Selesaikan langkah kalibrasi dulu.")
    calib = read_json(P.calibration)
    clip = read_json(P.clip_info)
    w, h = int(clip["width"]), int(clip["height"])
    duration = float(clip["duration_sec"])
    step = float(job.get("scanStepSec") or 2.0)

    device = pick_device()
    tracker.apply_geometry(calib["geometry"], device)
    H_img_to_court = np.array(calib["H_img_to_court"], dtype=np.float64)
    poly = np.array(calib["visible_polygon"], dtype=np.int32)
    obs_top_y = int(calib["obs_bar_top_y"])
    from ultralytics import YOLO

    model = YOLO(str(ensure_pose_model()))

    # Court-area mask (quarter size) for a cheap "is anything moving on court" signal
    sw, sh = max(1, w // 4), max(1, h // 4)
    mask = np.zeros((h, w), np.uint8)
    cv2.fillPoly(mask, [poly], 255)
    mask[obs_top_y:, :] = 0
    mask_small = cv2.resize(mask, (sw, sh), interpolation=cv2.INTER_NEAREST) > 0

    P.scan_thumbs.mkdir(parents=True, exist_ok=True)
    video = job_video_path(job, P)
    total = max(1, int(duration // step))
    print(f"Scan {video.name}: {duration / 60:.1f} menit, 1 frame/{step:g} dtk (~{total} sampel), device {device}", flush=True)

    cmd = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(video), "-an",
        "-vf", f"fps=1/{step:g},scale={w}:{h}",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-",
    ]
    frame_bytes = w * h * 3
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=frame_bytes * 4)
    assert proc.stdout is not None

    samples: list[list[float]] = []
    thumbs: list[int] = []
    prev_small = None
    next_thumb = 0.0
    last_pct = -1.0
    idx = 0
    t_start = time.perf_counter()
    try:
        while True:
            buf = proc.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            frame = np.frombuffer(buf, np.uint8).reshape(h, w, 3).copy()
            t = idx * step

            dets = tracker.detect_two_stage_pose(model, frame, poly, H_img_to_court, obs_top_y)
            near = sum(1 for d in dets if d["half"] == "near")
            far = sum(1 for d in dets if d["half"] == "far")

            small = cv2.cvtColor(cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
            motion = float(cv2.absdiff(small, prev_small)[mask_small].mean()) if prev_small is not None else 0.0
            prev_small = small
            samples.append([round(t, 1), min(near, 4), min(far, 4), round(motion, 2)])

            if t >= next_thumb:
                cv2.imwrite(
                    str(P.scan_thumbs / f"t_{int(t):06d}.jpg"),
                    cv2.resize(frame, (320, int(320 * h / w)), interpolation=cv2.INTER_AREA),
                    [int(cv2.IMWRITE_JPEG_QUALITY), 80],
                )
                thumbs.append(int(t))
                next_thumb += THUMB_EVERY_SEC

            idx += 1
            pct = min(100.0, idx / total * 100.0)
            if pct - last_pct >= 1.0:
                last_pct = pct
                speed = t / max(time.perf_counter() - t_start, 1e-6)
                print(f"Progress: {idx}/{total} ({pct:.1f}%) | scan {speed:.0f}× durasi video | menit {t / 60:.0f}", flush=True)
    finally:
        proc.stdout.close()
        proc.wait()

    if not samples:
        raise RuntimeError("Tidak ada frame yang terbaca dari video.")
    write_json(
        P.scan_json,
        {
            "stepSec": step,
            "durationSec": duration,
            "width": w,
            "height": h,
            "fields": ["t", "near", "far", "motion"],
            "samples": samples,
            "thumbEverySec": THUMB_EVERY_SEC,
            "thumbs": thumbs,
        },
        indent=None,
    )
    full = sum(1 for s in samples if s[1] >= 2 and s[2] >= 2)
    print(f"Scan selesai: {len(samples)} sampel, {full} dengan 4 pemain ({full / len(samples) * 100:.0f}%).", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", required=True, help="Full-live job folder (poc-ai/jobs/<id>)")
    main(parser.parse_args().job)
