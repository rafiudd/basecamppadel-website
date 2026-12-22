#!/usr/bin/env python3
"""
Shared helpers for running the Basecamp AI pipeline on ANY recording ("job mode"), as started from
the local studio page `/admin/ai`.

A job lives in `poc-ai/jobs/<id>/` (gitignored):
  job.json                 input written by the website (source, match window, names, calibration points)
  status.json              progress written by `job_runner.py` (read by the website)
  log.txt                  stdout/stderr of every step
  runs.json                how long each finished step (and its phases) took, newest last
  raw/match.mp4            the cut match clip
  raw/frame.jpg            reference frame shown in the calibration editor
  raw/clip_info.json       fps / size / duration of the clip
  calibration.json         homography + derived crop geometry
  calibration_preview.jpg  court grid + crops drawn over the reference frame
  tracks.json              per-frame player/ball tracks
  ball_track.json          TrackNetV3 ball position for every frame it was seen
  media/match_tracking.mp4 tracking video
  media/match_2d.mp4       2D radar video
  media/thumbs/*.jpg       moment thumbnails
  result.json              UI contract for the Basecamp AI screens

The original PoC thresholds were hand-tuned on one camera (Padel Hubz C2, 854x480). `derive_geometry`
re-expresses every one of those pixel constants relative to the calibrated court, so they follow the
camera instead of being fixed numbers. Run without `--job`, every script keeps its original PoC behavior.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]

# Far-baseline width (px) in the original C2 calibration that the PoC thresholds were tuned on.
REF_FAR_WIDTH_PX = 350.0

POSE_MODEL_PATH = Path("poc-ai/vendor/yolov8n-pose.pt")


class JobPaths:
    def __init__(self, job_dir: str | Path):
        self.root = Path(job_dir)
        self.job_json = self.root / "job.json"
        self.status_json = self.root / "status.json"
        self.log = self.root / "log.txt"
        self.raw = self.root / "raw"
        self.clip = self.raw / "match.mp4"
        self.ref_frame = self.raw / "frame.jpg"
        self.clip_info = self.raw / "clip_info.json"
        self.calibration = self.root / "calibration.json"
        self.calibration_preview = self.root / "calibration_preview.jpg"
        self.runs = self.root / "runs.json"
        self.tracks = self.root / "tracks.json"
        self.ball_track = self.root / "ball_track.json"
        self.media = self.root / "media"
        self.tracking_mp4 = self.media / "match_tracking.mp4"
        self.radar_mp4 = self.media / "match_2d.mp4"
        self.thumbs = self.media / "thumbs"
        self.result = self.root / "result.json"
        # Full-live jobs only
        self.scan_json = self.root / "scan.json"
        self.scan_thumbs = self.root / "scan" / "thumbs"


# YouTube sources are fetched at the best resolution up to `downloadMaxHeight` (1080), and every step
# analyses at the source's own resolution up to `maxHeight` (also 1080 since 9 Dec; older jobs keep
# 480). The pixel thresholds follow the calibrated court (`derive_geometry`) or the frame width
# (`shot_detection`), so they hold at any size. "<= 480p" used to fall to 360p on videos without 480p.
DOWNLOAD_MAX_H = 1080
ANALYSIS_MAX_H = 1080


def download_max_height(job: dict) -> int:
    return int(job.get("downloadMaxHeight") or DOWNLOAD_MAX_H)


def analysis_max_height(job: dict) -> int:
    return int(job.get("maxHeight") or ANALYSIS_MAX_H)


_H264_ARGS: list[str] | None = None


def h264_args(quality: int = 20) -> list[str]:
    """ffmpeg H.264 encoder arguments: NVENC when an NVIDIA GPU can encode (several times faster at
    1080p), libx264 otherwise. `quality` ~ x264 CRF (lower = sharper, bigger). POC_ENCODER=cpu forces x264."""
    global _H264_ARGS
    if _H264_ARGS is None:
        nvenc = False
        if os.environ.get("POC_ENCODER", "").strip().lower() != "cpu":
            import imageio_ffmpeg

            test = [
                imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error",
                "-f", "lavfi", "-i", "color=c=black:s=320x240:d=0.2", "-c:v", "h264_nvenc", "-f", "null", "-",
            ]
            try:
                nvenc = subprocess.run(test, capture_output=True, timeout=30).returncode == 0
            except (OSError, subprocess.TimeoutExpired):
                nvenc = False
        _H264_ARGS = (
            ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "{q}", "-b:v", "0"]
            if nvenc
            else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "{q}"]
        )
    return [a.replace("{q}", str(quality)) for a in _H264_ARGS] + ["-pix_fmt", "yuv420p"]


def rescale_calibration_points(job: dict, old_size: tuple[int, int], new_size: tuple[int, int]) -> bool:
    """The clicked court points are pixels of the analysis frame: when a re-download changes that
    size (e.g. 480p -> 1080p), scale them along so the admin doesn't have to click them again."""
    calib = job.get("calibration") or {}
    if not calib.get("points") or old_size == new_size or not all(old_size):
        return False
    sx, sy = new_size[0] / old_size[0], new_size[1] / old_size[1]
    calib["points"] = [{**p, "px": [round(p["px"][0] * sx, 1), round(p["px"][1] * sy, 1)]} for p in calib["points"]]
    if calib.get("obsBarTopY") is not None:
        calib["obsBarTopY"] = int(round(calib["obsBarTopY"] * sy))
    job["calibration"] = calib
    return True


def yt_format(max_h: int, audio: bool = True) -> str:
    """yt-dlp format: best video up to `max_h` (not AV1, which OpenCV can't always decode) + m4a audio."""
    v = f"bv*[height<={max_h}][vcodec!^=av01]"
    if not audio:
        return f"{v}/b[height<={max_h}]"
    return f"{v}+ba[ext=m4a]/{v}+ba/b[height<={max_h}]"


def yt_format_sort(max_h: int) -> list[str]:
    """yt-dlp sort: highest resolution up to `max_h` first, then H.264, then a plain https file over HLS."""
    return [f"res:{max_h}", "vcodec:h264", "proto:https"]


def analysis_size(width: int, height: int, max_h: int = ANALYSIS_MAX_H) -> tuple[int, int]:
    """Frame size every step analyses at: height capped at `max_h`, width kept even. The live scan,
    the calibration frame and every per-match cut use this same size, so clicked calibration points
    stay valid across them."""
    if height <= max_h:
        return int(width) - int(width) % 2, int(height) - int(height) % 2
    w = int(round(width * max_h / height))
    return w - w % 2, max_h


def probe_video(path: Path) -> dict:
    import cv2

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise RuntimeError(f"Video tidak bisa dibuka: {path}")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    info = {
        "fps": float(fps),
        "width": int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)),
        "height": int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)),
        "total_frames": int(cap.get(cv2.CAP_PROP_FRAME_COUNT)),
    }
    cap.release()
    info["duration_sec"] = info["total_frames"] / fps if fps else 0.0
    return info


def job_video_path(job: dict, paths: "JobPaths") -> Path:
    """The video a job works on: a full live that is a local file is read in place (not copied);
    everything else lives at `<job>/raw/match.mp4`."""
    if job.get("mode") == "live" and job["source"]["type"] == "file":
        return Path(job["source"]["path"])
    return paths.clip


def read_json(path: Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path: Path, data, indent: int | None = 2) -> None:
    """Atomic write (temp file + rename). On Windows the rename is refused while another process
    (the website, or the runner watching a match's status.json) has the file open for a moment,
    so it is retried for a few seconds before giving up."""
    import time

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f"{path.suffix}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")
    for attempt in range(40):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 39:
                tmp.unlink(missing_ok=True)
                raise
            time.sleep(0.05 + 0.01 * attempt)


def load_job(job_dir: str | Path) -> tuple[dict, JobPaths]:
    paths = JobPaths(job_dir)
    if not paths.job_json.exists():
        raise FileNotFoundError(f"job.json not found in {paths.root}")
    return read_json(paths.job_json), paths


def orient_homography(H_court_to_img: np.ndarray, visible_court_pts: np.ndarray) -> np.ndarray:
    """
    A homography is only defined up to scale, so its sign is arbitrary (the original C2 matrix has
    H[2][2] = -3.02). Flip it so that w > 0 for points we know are visible; then w <= 0 really
    means "behind the camera" in `project`.
    """
    ws = [H_court_to_img[2] @ np.array([x, y, 1.0]) for x, y in visible_court_pts]
    return -H_court_to_img if float(np.median(ws)) < 0 else H_court_to_img


def project(H_court_to_img: np.ndarray, xm: float, ym: float) -> tuple[float, float] | None:
    """Court meters -> image pixels. None when the point is behind the camera."""
    v = H_court_to_img @ np.array([xm, ym, 1.0], dtype=np.float64)
    if v[2] <= 1e-9:
        return None
    return float(v[0] / v[2]), float(v[1] / v[2])


def auto_visible_polygon(H_court_to_img: np.ndarray, width: int, obs_top_y: int, margin_m: float = 0.25) -> list[list[int]]:
    """Image-space outline of the court (plus a small homography margin), clipped to the frame and above the score bar."""
    lo, hi_x, hi_y = -margin_m, 10.0 + margin_m, 20.0 + margin_m
    samples: list[tuple[float, float]] = []
    steps = np.linspace(0.0, 1.0, 81)
    for t in steps:
        samples.append((lo + (hi_x - lo) * t, lo))      # far baseline
        samples.append((lo + (hi_x - lo) * t, hi_y))    # near baseline
        samples.append((lo, lo + (hi_y - lo) * t))      # left sideline
        samples.append((hi_x, lo + (hi_y - lo) * t))    # right sideline
    pts = []
    for xm, ym in samples:
        p = project(H_court_to_img, xm, ym)
        if p is None:
            continue
        pts.append([int(np.clip(p[0], 0, width - 1)), int(np.clip(p[1], 0, obs_top_y - 1))])
    if len(pts) < 3:
        raise ValueError("Kalibrasi tidak valid: garis lapangan tidak terproyeksi ke dalam frame.")
    import cv2

    hull = cv2.convexHull(np.array(pts, dtype=np.int32)).reshape(-1, 2)
    return [[int(x), int(y)] for x, y in hull]


def derive_geometry(H_court_to_img: np.ndarray, width: int, height: int, obs_top_y: int) -> dict:
    """
    Re-derives every pixel threshold of the original PoC from the calibrated court.
    Each factor is the original constant divided by the original far-baseline width (350 px), so on
    the original C2 calibration this returns the original numbers (215/138/648/280, 115, 260, ...).
    The camera is assumed to stand behind the NEAR baseline (court y = 20 m), looking at the far one (y = 0 m).
    """
    far_l = project(H_court_to_img, 0.0, 0.0)
    far_r = project(H_court_to_img, 10.0, 0.0)
    net_c = project(H_court_to_img, 5.0, 10.0)
    far_c = project(H_court_to_img, 5.0, 0.0)
    if None in (far_l, far_r, net_c, far_c):
        raise ValueError(
            "Kalibrasi tidak valid: baseline jauh atau net berada di belakang kamera. "
            "Pastikan titik 'jauh' benar-benar sisi lapangan yang jauh dari kamera."
        )
    fw = far_r[0] - far_l[0]
    far_base_y = far_c[1]
    net_y = net_c[1]
    if fw <= 8.0:
        raise ValueError("Kalibrasi tidak valid: baseline jauh terlalu sempit atau kiri/kanan tertukar.")
    if net_y <= far_base_y:
        raise ValueError("Kalibrasi tidak valid: net harus lebih dekat ke kamera daripada baseline jauh.")

    k = fw / REF_FAR_WIDTH_PX

    def clamp_x(v: float) -> int:
        return int(np.clip(round(v), 0, width - 1))

    def clamp_y(v: float) -> int:
        return int(np.clip(round(v), 0, max(obs_top_y - 1, 1)))

    far_x0 = clamp_x(far_l[0] - 0.12 * fw)
    far_x1 = clamp_x(far_r[0] + 0.125 * fw)
    far_y0 = clamp_y(far_base_y - 0.24 * fw)
    far_y1 = clamp_y(net_y + 0.036 * fw)
    if far_x1 - far_x0 < 16 or far_y1 - far_y0 < 16:
        raise ValueError("Kalibrasi tidak valid: area lapangan jauh terlalu kecil di frame.")

    return {
        "far_width_px": round(fw, 1),
        "scale_k": round(k, 4),
        "far_base_y": round(far_base_y, 1),
        "net_y": round(net_y, 1),
        "far_crop": [far_x0, far_y0, far_x1, far_y1],
        "near_y0": clamp_y(far_base_y - 0.306 * fw),
        "near_min_feet_y": round(net_y - 0.008 * fw, 1),
        "near_min_h": round(0.157 * fw, 1),
        "far_min_h": round(0.097 * fw, 1),
        "far_max_h": round(0.32 * fw, 1),
        "far_max_y2": round(net_y + 0.008 * fw, 1),
        "far_feet_floor_y": round(far_base_y - 0.5, 1),
        "poly_margin_px": round(10.0 * k, 1),
        "ball_mask_top_y": clamp_y(far_y0 - 0.18 * fw),
        "ball_y_floor": round(far_base_y, 1),
        "lob_ball_y": round(far_base_y - 0.04 * fw, 1),
        "wrist_px": round(0.149 * fw, 1),
        "wrist_px_div": round(0.171 * fw, 1),
        "obs_top_y": int(obs_top_y),
        "resolution": [int(width), int(height)],
    }


def pick_device() -> str:
    """`POC_DEVICE` env wins (e.g. `cpu`, `cuda:0`); otherwise CUDA when PyTorch can see a GPU."""
    forced = os.environ.get("POC_DEVICE", "").strip()
    if forced:
        return forced
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda:0"
    except Exception:
        pass
    return "cpu"


def ensure_pose_model(path: Path = POSE_MODEL_PATH) -> Path:
    """Downloads the stock Ultralytics `yolov8n-pose.pt` into poc-ai/vendor/ on first use."""
    path = Path(path)
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"Model {path} belum ada, mengunduh yolov8n-pose.pt dari Ultralytics ...", flush=True)
    from ultralytics import YOLO

    cwd = os.getcwd()
    try:
        os.chdir(path.parent)
        YOLO("yolov8n-pose.pt")  # downloads into the current directory
    finally:
        os.chdir(cwd)
    if not path.exists():
        raise FileNotFoundError(f"Gagal mengunduh model pose ke {path}")
    return path


def fmt_mmss(sec: float) -> str:
    s = max(0, int(round(sec)))
    return f"{s // 60:02d}:{s % 60:02d}"
