#!/usr/bin/env python3
"""
Ball detection with TrackNetV3 (Chen & Wang, 2024; https://github.com/qaz812345/TrackNetV3, MIT
license incl. the pretrained checkpoints). Experimental replacement for the colour-blob tracker in
run_padel_coach_poc.py (`detect_yellow_moving_ball`).

TrackNet looks at 8 consecutive frames plus the median background at 512x288 and outputs one
heatmap per frame; the ball is the largest blob above 0.5. Seeing motion over 8 frames is what lets it
ignore yellow-ish things that are not flying (skin, clothing, turf glare) and keep a blurred ball.

The public checkpoint was trained on badminton (shuttlecock) broadcasts, not padel: it is a starting
point to measure, and to fine-tune on labelled padel frames if needed.

Weights: poc-ai/vendor/tracknetv3/TrackNet_best.pt (+ InpaintNet_best.pt, unused for now), from the
official TrackNetV3_ckpts.zip. Loaded with `weights_only=True` (tensors only, no pickled code).

  python poc-ai/scripts/ball_tracknet.py --video clip.mp4 [--start 0 --seconds 60] --out balls.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn

TRACKNET_PATH = Path(__file__).resolve().parents[1] / "vendor" / "tracknetv3" / "TrackNet_best.pt"
WIDTH, HEIGHT = 512, 288
SEQ_LEN = 8
THRESHOLD = 0.5


# ---- Model (architecture copied from TrackNetV3 model.py, MIT) ---------------------------------
class _Conv2DBlock(nn.Module):
    def __init__(self, in_dim: int, out_dim: int):
        super().__init__()
        self.conv = nn.Conv2d(in_dim, out_dim, kernel_size=3, padding="same", bias=False)
        self.bn = nn.BatchNorm2d(out_dim)
        self.relu = nn.ReLU()

    def forward(self, x):
        return self.relu(self.bn(self.conv(x)))


class _Double2DConv(nn.Module):
    def __init__(self, in_dim: int, out_dim: int):
        super().__init__()
        self.conv_1 = _Conv2DBlock(in_dim, out_dim)
        self.conv_2 = _Conv2DBlock(out_dim, out_dim)

    def forward(self, x):
        return self.conv_2(self.conv_1(x))


class _Triple2DConv(nn.Module):
    def __init__(self, in_dim: int, out_dim: int):
        super().__init__()
        self.conv_1 = _Conv2DBlock(in_dim, out_dim)
        self.conv_2 = _Conv2DBlock(out_dim, out_dim)
        self.conv_3 = _Conv2DBlock(out_dim, out_dim)

    def forward(self, x):
        return self.conv_3(self.conv_2(self.conv_1(x)))


class TrackNet(nn.Module):
    def __init__(self, in_dim: int, out_dim: int):
        super().__init__()
        self.down_block_1 = _Double2DConv(in_dim, 64)
        self.down_block_2 = _Double2DConv(64, 128)
        self.down_block_3 = _Triple2DConv(128, 256)
        self.bottleneck = _Triple2DConv(256, 512)
        self.up_block_1 = _Triple2DConv(768, 256)
        self.up_block_2 = _Double2DConv(384, 128)
        self.up_block_3 = _Double2DConv(192, 64)
        self.predictor = nn.Conv2d(64, out_dim, (1, 1))
        self.sigmoid = nn.Sigmoid()

    def forward(self, x):
        pool = nn.MaxPool2d((2, 2), stride=(2, 2))
        up = nn.Upsample(scale_factor=2)
        x1 = self.down_block_1(x)
        x2 = self.down_block_2(pool(x1))
        x3 = self.down_block_3(pool(x2))
        x = self.bottleneck(pool(x3))
        x = self.up_block_1(torch.cat([up(x), x3], dim=1))
        x = self.up_block_2(torch.cat([up(x), x2], dim=1))
        x = self.up_block_3(torch.cat([up(x), x1], dim=1))
        return self.sigmoid(self.predictor(x))


def load_tracknet(device: str, path: Path = TRACKNET_PATH) -> TrackNet:
    if not path.exists():
        raise FileNotFoundError(
            f"{path} belum ada. Unduh TrackNetV3_ckpts.zip dari https://github.com/qaz812345/TrackNetV3 "
            "(link 'checkpoints' di README) dan taruh TrackNet_best.pt di poc-ai/vendor/tracknetv3/."
        )
    ckpt = torch.load(path, map_location="cpu", weights_only=True)
    params = ckpt["param_dict"]
    assert params["seq_len"] == SEQ_LEN and params["bg_mode"] == "concat", params
    model = TrackNet(in_dim=(SEQ_LEN + 1) * 3, out_dim=SEQ_LEN)
    model.load_state_dict(ckpt["model"])
    return model.to(device).eval()


# ---- Inference --------------------------------------------------------------------------------
def _prep(frame_bgr: np.ndarray) -> np.ndarray:
    """BGR frame -> RGB 512x288, channels first, uint8."""
    rgb = cv2.cvtColor(cv2.resize(frame_bgr, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    return np.moveaxis(rgb, -1, 0)


def median_background(video: Path, start_frame: int, end_frame: int, samples: int = 150) -> np.ndarray:
    cap = cv2.VideoCapture(str(video))
    frames = []
    for idx in np.linspace(start_frame, max(start_frame, end_frame - 1), samples, dtype=int):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, f = cap.read()
        if ok:
            frames.append(_prep(f))
    cap.release()
    return np.median(np.stack(frames), axis=0).astype(np.uint8)


def _blob_center(heatmap: np.ndarray) -> tuple[float, float, float] | None:
    """Largest blob above THRESHOLD -> (x, y, peak) in heatmap pixels, like TrackNetV3 predict_location."""
    mask = (heatmap > THRESHOLD).astype(np.uint8)
    if not mask.any():
        return None
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best = max(contours, key=lambda c: cv2.boundingRect(c)[2] * cv2.boundingRect(c)[3])
    x, y, w, h = cv2.boundingRect(best)
    peak = float(heatmap[y : y + h, x : x + w].max())
    return x + w / 2.0, y + h / 2.0, peak


@torch.no_grad()
def track_ball(
    video: Path,
    start_sec: float = 0.0,
    seconds: float | None = None,
    device: str = "cuda:0",
    batch: int = 4,
    model: TrackNet | None = None,
    progress: bool = True,
    progress_range: tuple[float, float] = (0.0, 100.0),
) -> dict:
    """Ball position for every frame in the window: {fps, width, height, frames: [[frame, sec, x, y, conf] | [frame, sec, None, None, 0]]}.
    Windows of 8 frames, no overlap (TrackNetV3 'nonoverlap' eval mode)."""
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    vw, vh = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    f0 = int(start_sec * fps)
    f1 = total if seconds is None else min(total, f0 + int(seconds * fps))
    sx, sy = vw / WIDTH, vh / HEIGHT

    model = model or load_tracknet(device)
    bg = torch.from_numpy(median_background(video, f0, f1)).float().div_(255.0)

    cap.set(cv2.CAP_PROP_POS_FRAMES, f0)
    out: list[list] = []
    window: list[np.ndarray] = []
    pending: list[torch.Tensor] = []
    pending_idx: list[int] = []
    n_windows = max(1, (f1 - f0) // SEQ_LEN)
    t0 = time.perf_counter()

    def flush() -> None:
        if not pending:
            return
        x = torch.stack(pending).to(device)
        y = model(x).float().cpu().numpy()  # (B, 8, 288, 512)
        for b, first in enumerate(pending_idx):
            for k in range(SEQ_LEN):
                fi = first + k
                hit = _blob_center(y[b, k])
                sec = round(fi / fps, 3)
                if hit is None:
                    out.append([fi, sec, None, None, 0.0])
                else:
                    out.append([fi, sec, round(hit[0] * sx, 1), round(hit[1] * sy, 1), round(hit[2], 3)])
        pending.clear()
        pending_idx.clear()

    fi = f0
    while fi < f1:
        ok, frame = cap.read()
        if not ok:
            break
        window.append(_prep(frame))
        fi += 1
        if len(window) == SEQ_LEN:
            frames = torch.from_numpy(np.concatenate(window, axis=0)).float().div_(255.0)
            pending.append(torch.cat([bg, frames], dim=0))
            pending_idx.append(fi - SEQ_LEN)
            window = []
            if len(pending) == batch:
                flush()
                done = len(out) // SEQ_LEN
                if progress and done % (batch * 25) == 0:
                    lo, hi = progress_range
                    pct = lo + (hi - lo) * min(1.0, done / n_windows)
                    speed = done * SEQ_LEN / max(time.perf_counter() - t0, 1e-6)
                    print(f"Progress: {done}/{n_windows} ({pct:.1f}%) | bola TrackNet {speed:.0f} fps", flush=True)
    flush()
    cap.release()
    elapsed = time.perf_counter() - t0
    return {
        "model": "TrackNetV3 (badminton checkpoint)",
        "fps": fps,
        "width": vw,
        "height": vh,
        "startSec": start_sec,
        "elapsedSec": round(elapsed, 1),
        "fields": ["frame", "sec", "x", "y", "conf"],
        "frames": out,
    }


def clean_track(frames: list[list], max_jump_px: float, window: int = 2) -> dict[int, tuple[float, float, float]]:
    """Frame -> (x, y, conf), keeping only detections that have another one within `window` frames
    and `max_jump_px` pixels: a flying ball shows up in a run of frames, a stray blob doesn't."""
    hits = {f: (x, y, c) for f, _sec, x, y, c in frames if x is not None}
    kept = {}
    for f, (x, y, c) in hits.items():
        for nb in range(f - window, f + window + 1):
            if nb != f and nb in hits and np.hypot(hits[nb][0] - x, hits[nb][1] - y) <= max_jump_px * abs(nb - f):
                kept[f] = (x, y, c)
                break
    return kept


def tracknet_available(path: Path = TRACKNET_PATH) -> bool:
    return path.exists()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--seconds", type=float, default=None)
    ap.add_argument("--device", default="cuda:0" if torch.cuda.is_available() else "cpu")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    res = track_ball(Path(a.video), a.start, a.seconds, a.device)
    seen = sum(1 for r in res["frames"] if r[2] is not None)
    print(f"{len(res['frames'])} frame, bola terlihat di {seen} ({seen / max(1, len(res['frames'])):.0%}), {res['elapsedSec']} dtk", file=sys.stderr)
    Path(a.out).write_text(json.dumps(res), encoding="utf-8")
