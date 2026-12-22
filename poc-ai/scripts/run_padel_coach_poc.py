#!/usr/bin/env python3
"""
Basecamp Video Analytics PoC — Core CV Execution & Full Single-Match Tracking Pipeline
- Preserves native 4-model `OmarhAhmed/ai-padel-coach` benchmark in `poc-ai/outputs/model_benchmarks.json`
  and appends our Two-Stage Far-Court Zoom `yolov8n-pose.pt` benchmark.
- Tracks ALL 4 players + 17-keypoint skeletons + 15fps ball trajectory + 2D Court Homography
  across the ENTIRE isolated single match (`single_match_full.mp4`, 595s = 09:55).
- The tracking video is drawn in a second pass at the clip's own resolution and frame rate, players
  interpolated between the 3 fps pose samples, ball from the per-frame track (TrackNet).
- Exports:
  - `poc-ai/outputs/full_match_tracks.json`
  - `public/poc-ai/match_tracking.mp4` (H.264 + AAC web video with tracking + pose + ball comet + 2D PIP)
  - `public/poc-ai/match_2d.mp4` (H.264 + AAC web video with synchronized Peta 2D Tactical Radar)

Job mode (`--job poc-ai/jobs/<id>`): same tracker on the job's own clip, with every pixel threshold
taken from `<job>/calibration.json` (see `job_common.derive_geometry`) instead of the C2 constants
below, GPU when available, and outputs written into the job folder. The benchmark pass is skipped.
"""
import argparse
import json
import os
import subprocess
import sys
import time
from collections import deque
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np
import psutil
import torch
from ultralytics import YOLO

from job_common import h264_args

torch.set_num_threads(8)

CALIB_PATH = Path("poc-ai/configs/court_calibration.json")
BENCH_VIDEO = Path("poc-ai/raw_videos/single_match_bench_45s.mp4")
FULL_VIDEO = Path("poc-ai/raw_videos/single_match_full.mp4")
OUT_DIR = Path("poc-ai/outputs")
PUBLIC_DIR = Path("public/poc-ai")
POSE_MODEL_PATH = Path("poc-ai/vendor/yolov8n-pose.pt")

# COCO 17-keypoint skeleton pairs
COCO_SKELETON = [
    (5, 6), (5, 7), (7, 9), (6, 8), (8, 10),
    (5, 11), (6, 12), (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),
]

# Pixel geometry of the original PoC camera (Padel Hubz C2, 854x480). Job mode overwrites all of
# these from the calibration through `apply_geometry`, so they follow whichever camera is analysed.
FAR_X0, FAR_Y0, FAR_X1, FAR_Y1 = 215, 138, 648, 280
FAR_WIDTH_PX = 350.0
NET_Y = 267.0
NEAR_Y0 = 115
NEAR_MIN_FEET_Y = 264.0    # near players' feet must be below this (net line)
NEAR_MIN_H = 55.0          # min bbox height of a near player
FAR_MIN_H, FAR_MAX_H = 34.0, 112.0  # bbox height range of a far player
FAR_MAX_Y2 = 270.0         # far player's feet can't be lower than this (net line)
FAR_FEET_FLOOR_Y = 221.5   # far feet are clamped to the far baseline
POLY_MARGIN_PX = 10.0      # how far outside the court polygon a player may stand
BALL_MASK_TOP_Y = 75       # ignore yellow blobs above this (ceiling, banners)
BALL_SCALE = 1.0           # px distances / areas of the ball tracker scale with the court size
BALL_Y_FLOOR = 222.0       # ball pixel y used for court projection is clamped to the far baseline
FAR_IMGSZ = 512            # YOLO input size for the far-court crop (bigger crops at 1080p get more)
# YOLO input size for the full-width near-court ROI. 448 was tuned for 854-wide video; a 1920-wide
# frame squeezed into 448 shrinks near players ~4x and most samples lose one or both of them.
NEAR_IMGSZ = 448
DEVICE = "cpu"
# Overlay sizes (fonts, lines, mini radar) are designed for an 854-wide frame and scaled from there;
# the 2D radar video is always drawn at this size.
REF_DRAW_WIDTH = 854
RADAR_SIZE = (854, 480)
HUD_SUBTITLE = "Padel Hubz · Court 2"
HUD_CALIB_ERR = "0.08m"
RADAR_SLOT_LABELS = ["A1 (#5 Abu)", "A2 (Hitam)", "B1 (Kiri)", "B2 (Kanan)"]


def apply_geometry(geom: dict, device: str) -> None:
    """Job mode: replace the C2 pixel constants with ones derived from this job's calibration."""
    global FAR_X0, FAR_Y0, FAR_X1, FAR_Y1, FAR_WIDTH_PX, NET_Y, NEAR_Y0, NEAR_MIN_FEET_Y, NEAR_MIN_H
    global FAR_MIN_H, FAR_MAX_H, FAR_MAX_Y2, FAR_FEET_FLOOR_Y, POLY_MARGIN_PX, BALL_MASK_TOP_Y
    global BALL_SCALE, BALL_Y_FLOOR, DEVICE, FAR_IMGSZ, NEAR_IMGSZ
    FAR_X0, FAR_Y0, FAR_X1, FAR_Y1 = geom["far_crop"]
    FAR_WIDTH_PX = float(geom.get("far_width_px") or (350.0 * float(geom["scale_k"])))
    NET_Y = float(geom.get("net_y") or 267.0 * float(geom["scale_k"]))
    # 512 for the ~430 px crop at 480p (unchanged); a 1080p crop keeps more of its detail, up to 960
    FAR_IMGSZ = int(min(960, max(512, round(max(FAR_X1 - FAR_X0, FAR_Y1 - FAR_Y0) / 32) * 32)))
    # Same downscale as the 480p tuning: 448 at 480p, ~576 at 720p, 896 at 1080p
    NEAR_IMGSZ = int(min(960, max(448, round(448 * float(geom["scale_k"]) / 32) * 32)))
    NEAR_Y0 = int(geom["near_y0"])
    NEAR_MIN_H = float(geom["near_min_h"])
    FAR_MIN_H, FAR_MAX_H = float(geom["far_min_h"]), float(geom["far_max_h"])
    FAR_FEET_FLOOR_Y = float(geom["far_feet_floor_y"])
    BALL_MASK_TOP_Y = int(geom["ball_mask_top_y"])
    BALL_SCALE = float(geom["scale_k"])
    BALL_Y_FLOOR = float(geom["ball_y_floor"])
    # Enforce tight net/polygon caps even when re-running jobs calibrated with older wide margins.
    NEAR_MIN_FEET_Y = max(float(geom["near_min_feet_y"]), NET_Y - 0.008 * FAR_WIDTH_PX)
    FAR_MAX_Y2 = min(float(geom["far_max_y2"]), NET_Y + 0.008 * FAR_WIDTH_PX)
    POLY_MARGIN_PX = min(float(geom["poly_margin_px"]), 10.0 * BALL_SCALE)
    DEVICE = device


def px_to_court_raw(H: np.ndarray, u: float, v: float) -> tuple[float, float] | None:
    """Unclipped pixel -> court meters, preserving homography sign. Returns None near the horizon."""
    vec = H @ np.array([u, v, 1.0], dtype=np.float64)
    if abs(vec[2]) <= 1e-8:
        return None
    return float(vec[0] / vec[2]), float(vec[1] / vec[2])


def px_to_court(H: np.ndarray, u: float, v: float) -> tuple[float, float]:
    vec = H @ np.array([u, v, 1.0], dtype=np.float64)
    # Homogeneous divide must keep the sign of w; abs() flipped coordinates for negative w.
    w = vec[2] if abs(vec[2]) > 1e-8 else 1e-8
    vec = vec / w
    return float(np.clip(vec[0], -1.0, 11.0)), float(np.clip(vec[1], -1.5, 21.5))


def _bbox_iou(a: list[float], b: list[float]) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    return inter / max(area_a + area_b - inter, 1e-6)


def _has_body_keypoints(kps: list[list[float]] | None, min_valid: int = 3) -> bool:
    if kps is None:
        return True
    return sum(1 for kx, ky in kps if kx > 1.0 and ky > 1.0) >= min_valid


def _dedup_cross_half(dets: list[dict]) -> list[dict]:
    """Drops duplicate near/far detections of the same player standing near the net."""
    if len(dets) < 2:
        return dets
    drop = set()
    for i in range(len(dets)):
        if i in drop:
            continue
        for j in range(i + 1, len(dets)):
            if j in drop or dets[i]["half"] == dets[j]["half"]:
                continue
            if _bbox_iou(dets[i]["bbox"], dets[j]["bbox"]) >= 0.45:
                ym_i, ym_j = dets[i]["court_m"][1], dets[j]["court_m"][1]
                avg_y = 0.5 * (ym_i + ym_j)
                prefer_half = "far" if avg_y < 10.0 else "near"
                if dets[i]["half"] != prefer_half and dets[j]["half"] == prefer_half:
                    drop.add(i)
                elif dets[j]["half"] != prefer_half and dets[i]["half"] == prefer_half:
                    drop.add(j)
                elif dets[i]["conf"] < dets[j]["conf"]:
                    drop.add(i)
                else:
                    drop.add(j)
    return [d for idx, d in enumerate(dets) if idx not in drop]


def detect_two_stage_pose(
    m_pose: YOLO,
    frame: np.ndarray,
    poly: np.ndarray,
    H_img_to_court: np.ndarray,
    obs_top_y: int,
) -> list[dict]:
    """
    Two-Stage Multi-Scale Pose Extraction:
    - Stage A: Near-court ROI (`frame[NEAR_Y0:obs_top_y, :]`, imgsz=NEAR_IMGSZ) -> near-team pose
    - Stage B: Far-court 2x Zoom Crop (`frame[FAR_Y0:FAR_Y1, FAR_X0:FAR_X1]`, imgsz=FAR_IMGSZ) -> small far-court players
    Both stages enforce unclipped court bounds, visible polygon containment, and box/keypoint sanity
    so bystanders outside the glass walls or behind the far court are rejected.
    """
    dets = []
    near_min_w = 12.0 * BALL_SCALE
    far_min_w = 8.0 * BALL_SCALE
    far_raw_min_y = FAR_FEET_FLOOR_Y - 0.06 * FAR_WIDTH_PX

    # Stage A: Near-court players (feet_y >= NEAR_MIN_FEET_Y)
    r_near = m_pose.predict(frame[NEAR_Y0:obs_top_y, :], imgsz=NEAR_IMGSZ, conf=0.26, device=DEVICE, verbose=False)[0]
    if r_near.boxes is not None and len(r_near.boxes) > 0:
        boxes = r_near.boxes.xyxy.cpu().numpy()
        confs = r_near.boxes.conf.cpu().numpy()
        kps_all = r_near.keypoints.xy.cpu().numpy() if (r_near.keypoints is not None and r_near.keypoints.xy is not None) else None
        for i in range(len(boxes)):
            x1, y1, x2, y2 = float(boxes[i][0]), float(boxes[i][1] + NEAR_Y0), float(boxes[i][2]), float(boxes[i][3] + NEAR_Y0)
            bw, bh = x2 - x1, y2 - y1
            fx, fy = 0.5 * (x1 + x2), min(y2, float(obs_top_y - 1))
            if fy < NEAR_MIN_FEET_Y or bh < NEAR_MIN_H or bw < max(near_min_w, 0.16 * bh):
                continue
            if cv2.pointPolygonTest(poly, (fx, fy), True) < -POLY_MARGIN_PX:
                continue
            raw = px_to_court_raw(H_img_to_court, fx, fy)
            if raw is None:
                continue
            xm, ym = raw
            if not (-0.22 <= xm <= 10.22 and 9.70 <= ym <= 20.50):
                continue
            kps = None
            if kps_all is not None and i < len(kps_all):
                kps = [[round(float(kx), 1), round(float(ky + NEAR_Y0), 1) if ky > 1 else 0.0] for kx, ky in kps_all[i]]
                if not _has_body_keypoints(kps, min_valid=3):
                    continue
            dets.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "feet_px": [round(fx, 1), round(fy, 1)],
                "court_m": [round(xm, 3), round(ym, 3)],
                "conf": round(float(confs[i]), 3),
                "kps": kps,
                "half": "near",
                "in_court": bool(0.0 <= xm <= 10.0 and 10.0 <= ym <= 20.2),
            })

    # Stage B: Far-court Zoom Crop (feet_y <= FAR_MAX_Y2)
    r_far = m_pose.predict(frame[FAR_Y0:FAR_Y1, FAR_X0:FAR_X1], imgsz=FAR_IMGSZ, conf=0.24, device=DEVICE, verbose=False)[0]
    if r_far.boxes is not None and len(r_far.boxes) > 0:
        boxes = r_far.boxes.xyxy.cpu().numpy()
        confs = r_far.boxes.conf.cpu().numpy()
        kps_all = r_far.keypoints.xy.cpu().numpy() if (r_far.keypoints is not None and r_far.keypoints.xy is not None) else None
        for i in range(len(boxes)):
            x1 = float(boxes[i][0] + FAR_X0)
            y1 = float(boxes[i][1] + FAR_Y0)
            x2 = float(boxes[i][2] + FAR_X0)
            y2 = float(boxes[i][3] + FAR_Y0)
            bw, bh = x2 - x1, y2 - y1
            # Exclude giant foreground heads/torsos and thin edge noise
            if bh < FAR_MIN_H or bh > FAR_MAX_H or bw < max(far_min_w, 0.16 * bh) or y2 > FAR_MAX_Y2:
                continue
            # Reject detections standing far behind the back glass before clamping jump feet
            fx = 0.5 * (x1 + x2)
            if y2 < far_raw_min_y:
                continue
            raw_unclamped = px_to_court_raw(H_img_to_court, fx, y2)
            if raw_unclamped is None or raw_unclamped[1] < -2.0:
                continue
            fy = max(y2, FAR_FEET_FLOOR_Y)
            if cv2.pointPolygonTest(poly, (fx, fy), True) < -POLY_MARGIN_PX:
                continue
            raw = px_to_court_raw(H_img_to_court, fx, fy)
            if raw is None:
                continue
            xm, ym = raw
            if not (-0.22 <= xm <= 10.22 and -0.35 <= ym <= 10.15):
                continue
            kps = None
            if kps_all is not None and i < len(kps_all):
                kps = [
                    [round(float(kx + FAR_X0), 1) if kx > 1 else 0.0, round(float(ky + FAR_Y0), 1) if ky > 1 else 0.0]
                    for kx, ky in kps_all[i]
                ]
                if not _has_body_keypoints(kps, min_valid=3):
                    continue
            dets.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "feet_px": [round(fx, 1), round(fy, 1)],
                "court_m": [round(xm, 3), round(ym, 3)],
                "conf": round(float(confs[i]), 3),
                "kps": kps,
                "half": "far",
                "in_court": bool(0.0 <= xm <= 10.0 and -0.1 <= ym <= 10.0),
            })

    return _dedup_cross_half(dets)


def compute_background_median(video_path: Path, n_samples: int = 45) -> np.ndarray:
    cap = cv2.VideoCapture(str(video_path))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    idxs = np.linspace(0, max(total - 1, 1), n_samples, dtype=int)
    samples = []
    for idx in idxs:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, f = cap.read()
        if ok:
            samples.append(f)
    cap.release()
    return np.median(np.stack(samples, axis=0), axis=0).astype(np.uint8)


def detect_yellow_moving_ball(
    frame_bgr: np.ndarray,
    bg_bgr: np.ndarray,
    prev_bgr: np.ndarray | None,
    obs_top_y: int,
    last_ball: tuple[float, float] | None,
) -> tuple[float, float, float] | None:
    roi = frame_bgr[:obs_top_y, :]
    bg_roi = bg_bgr[:obs_top_y, :]

    diff_bg = cv2.absdiff(roi, bg_roi)
    diff_gray = cv2.cvtColor(diff_bg, cv2.COLOR_BGR2GRAY)
    if prev_bgr is not None:
        diff_prev = cv2.cvtColor(cv2.absdiff(roi, prev_bgr[:obs_top_y, :]), cv2.COLOR_BGR2GRAY)
        motion = cv2.bitwise_and(diff_gray, diff_prev)
    else:
        motion = diff_gray

    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    mask_yellow = cv2.inRange(hsv, np.array([18, 42, 115]), np.array([52, 255, 255]))
    _, mask_mot = cv2.threshold(motion, 15, 255, cv2.THRESH_BINARY)
    mask = cv2.bitwise_and(mask_yellow, mask_mot)
    mask[:BALL_MASK_TOP_Y, :] = 0

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best = None
    best_score = -1.0
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < 3.0 * BALL_SCALE**2 or area > 190.0 * BALL_SCALE**2:
            continue
        x, y, bw, bh = cv2.boundingRect(cnt)
        if max(bw, bh) / max(min(bw, bh), 1) > 3.8:
            continue
        cx, cy = x + bw * 0.5, y + bh * 0.5
        patch_val = float(diff_gray[int(cy), int(cx)])
        score = patch_val + min(area / BALL_SCALE**2, 40.0) * 1.5
        if last_ball is not None:
            dist = float(np.hypot(cx - last_ball[0], cy - last_ball[1])) / BALL_SCALE
            if dist > 230.0:
                score *= 0.35
            else:
                score += max(0.0, 120.0 - dist * 0.55)
        if score > best_score:
            best_score = score
            best = (round(cx, 1), round(cy, 1), round(min(score / 180.0, 0.99), 3))
    return best


class FourSlotStabilizer:
    ANCHORS_M = [
        (2.4, 15.2),  # Slot 0: Tim A Kiri
        (7.6, 15.2),  # Slot 1: Tim A Kanan
        (2.5, 3.0),   # Slot 2: Tim B Kiri
        (7.5, 3.0),   # Slot 3: Tim B Kanan
    ]
    MAX_DIRECT_MISS = 12   # ~4 s @ 3 fps pose sampling
    EDGE_MAX_MISS = 6      # ~2 s: fringe detections only keep an active player, never steal a lost slot
    EDGE_MAX_DIST_M = 2.2
    REACQUIRE_HITS = 2     # consecutive core-court frames required before locking/re-acquiring a slot
    REACQUIRE_STEP_M = 1.6

    def __init__(self):
        self.state_m = [list(a) for a in self.ANCHORS_M]
        self.state_bbox = [None, None, None, None]
        self.state_kps = [None, None, None, None]
        self.missing_age = [99, 99, 99, 99]
        self.has_lock = [False, False, False, False]
        self.pending: list[dict | None] = [None, None, None, None]

    @staticmethod
    def _is_core(det: dict, half: str) -> bool:
        xm, ym = det["court_m"]
        if not (0.15 <= xm <= 9.85):
            return False
        if half == "near":
            return 10.05 <= ym <= 19.95
        return 0.05 <= ym <= 9.95

    @staticmethod
    def _dist_m(a: list[float] | tuple[float, float], b: list[float] | tuple[float, float]) -> float:
        return float(np.hypot(a[0] - b[0], a[1] - b[1]))

    def _can_direct_match(self, det: dict, slot: int, half: str) -> tuple[bool, float]:
        if not self.has_lock[slot] or self.missing_age[slot] > self.MAX_DIRECT_MISS:
            return False, float("inf")
        dist = self._dist_m(det["court_m"], self.state_m[slot])
        core = self._is_core(det, half)
        if not core:
            if self.missing_age[slot] > self.EDGE_MAX_MISS or dist > self.EDGE_MAX_DIST_M:
                return False, float("inf")
            return True, dist + 1.2
        max_reach = 2.6 + 0.20 * self.missing_age[slot]
        if dist > max_reach:
            return False, float("inf")
        return True, dist

    def update(self, detections: list[dict]) -> list[dict | None]:
        near_dets = [d for d in detections if d.get("half") == "near"]
        far_dets = [d for d in detections if d.get("half") == "far"]

        assigned = [None, None, None, None]
        self._assign_half(near_dets, [0, 1], "near", assigned)
        self._assign_half(far_dets, [2, 3], "far", assigned)

        out = []
        for s in range(4):
            d = assigned[s]
            if d is not None:
                # Far-court players are ~40px tall: 1px of foot noise = metres. Smooth them harder.
                base_alpha = 0.38 if s >= 2 else 0.62
                alpha = base_alpha if (self.has_lock[s] and self.missing_age[s] <= 3) else 1.0
                sm_x = alpha * d["court_m"][0] + (1 - alpha) * self.state_m[s][0]
                sm_y = alpha * d["court_m"][1] + (1 - alpha) * self.state_m[s][1]
                self.state_m[s] = [round(sm_x, 3), round(sm_y, 3)]
                self.state_bbox[s] = d["bbox"]
                self.state_kps[s] = d["kps"]
                self.missing_age[s] = 0
                self.has_lock[s] = True
                self.pending[s] = None
                out.append({
                    "slot": s,
                    "bbox": d["bbox"],
                    "court_m": list(self.state_m[s]),
                    "kps": d["kps"],
                    "conf": d["conf"],
                    "interpolated": False,
                })
            elif self.has_lock[s] and self.missing_age[s] < 4 and self.state_bbox[s] is not None:
                self.missing_age[s] += 1
                out.append({
                    "slot": s,
                    "bbox": self.state_bbox[s],
                    "court_m": list(self.state_m[s]),
                    "kps": self.state_kps[s],
                    "conf": 0.0,
                    "interpolated": True,
                })
            else:
                self.missing_age[s] += 1
                out.append(None)
        return out

    def _assign_half(self, dets: list[dict], slots: list[int], half: str, assigned: list):
        s0, s1 = slots
        if not dets:
            for s in slots:
                self._decay_pending(s)
            return

        # Keep up to 4 best candidates, preferring core-court detections over edge detections.
        cands = sorted(dets, key=lambda d: (self._is_core(d, half), d["conf"]), reverse=True)[:4]

        # 1. Optimal 1-to-1 gated matching for currently locked slots.
        best_count = 0
        best_cost = float("inf")
        best_pair: tuple[int | None, int | None] = (None, None)

        n = len(cands)
        elig0 = [self._can_direct_match(cands[i], s0, half) for i in range(n)]
        elig1 = [self._can_direct_match(cands[i], s1, half) for i in range(n)]

        for i in range(n):
            if elig0[i][0]:
                if 1 > best_count or (1 == best_count and elig0[i][1] < best_cost):
                    best_count, best_cost, best_pair = 1, elig0[i][1], (i, None)
            if elig1[i][0]:
                if 1 > best_count or (1 == best_count and elig1[i][1] < best_cost):
                    best_count, best_cost, best_pair = 1, elig1[i][1], (None, i)
            for j in range(n):
                if i == j or not (elig0[i][0] and elig1[j][0]):
                    continue
                if self._dist_m(cands[i]["court_m"], cands[j]["court_m"]) < 0.45 and _bbox_iou(cands[i]["bbox"], cands[j]["bbox"]) >= 0.45:
                    continue
                total = elig0[i][1] + elig1[j][1]
                if 2 > best_count or (2 == best_count and total < best_cost):
                    best_count, best_cost, best_pair = 2, total, (i, j)

        used_indices: set[int] = set()
        if best_pair[0] is not None:
            assigned[s0] = cands[best_pair[0]]
            used_indices.add(best_pair[0])
        if best_pair[1] is not None:
            assigned[s1] = cands[best_pair[1]]
            used_indices.add(best_pair[1])

        # 2. Multi-frame core-court confirmation for unassigned (uninitialized or lost) slots.
        unassigned = [s for s in slots if assigned[s] is None]
        if not unassigned:
            return

        min_acquire_conf = 0.28 if half == "near" else 0.24
        leftover: list[tuple[int, dict]] = []
        for idx, d in enumerate(cands):
            if idx in used_indices:
                continue
            if not self._is_core(d, half) or d["conf"] < min_acquire_conf:
                continue
            # Do not re-acquire a missing slot onto a duplicate box of the teammate already tracked.
            teammate_conflict = False
            for s in slots:
                mate = assigned[s]
                if mate is not None and (
                    self._dist_m(d["court_m"], mate["court_m"]) < 0.80 or _bbox_iou(d["bbox"], mate["bbox"]) >= 0.35
                ):
                    teammate_conflict = True
                    break
            if not teammate_conflict:
                leftover.append((idx, d))

        if not leftover:
            for s in unassigned:
                self._decay_pending(s)
            return

        # Match each leftover core candidate to at most one unassigned slot.
        chosen: dict[int, dict] = {}
        if len(unassigned) == 1:
            s = unassigned[0]
            best_d = min(
                leftover,
                key=lambda item: self._acquire_cost(item[1], s),
            )[1]
            chosen[s] = best_d
        else:
            # Two unassigned slots: find best 1-to-1 assignment (either 1 or 2 leftover detections).
            best_acq_count = 0
            best_acq_cost = float("inf")
            best_acq: tuple[dict | None, dict | None] = (None, None)
            m = len(leftover)
            for i in range(m):
                d_i = leftover[i][1]
                c_i0 = self._acquire_cost(d_i, s0)
                if 1 > best_acq_count or (1 == best_acq_count and c_i0 < best_acq_cost):
                    best_acq_count, best_acq_cost, best_acq = 1, c_i0, (d_i, None)
                c_i1 = self._acquire_cost(d_i, s1)
                if 1 > best_acq_count or (1 == best_acq_count and c_i1 < best_acq_cost):
                    best_acq_count, best_acq_cost, best_acq = 1, c_i1, (None, d_i)
                for j in range(m):
                    if i == j:
                        continue
                    d_j = leftover[j][1]
                    if self._dist_m(d_i["court_m"], d_j["court_m"]) < 0.60:
                        continue
                    c_tot = self._acquire_cost(d_i, s0) + self._acquire_cost(d_j, s1)
                    if 2 > best_acq_count or (2 == best_acq_count and c_tot < best_acq_cost):
                        best_acq_count, best_acq_cost, best_acq = 2, c_tot, (d_i, d_j)
            if best_acq[0] is not None:
                chosen[s0] = best_acq[0]
            if best_acq[1] is not None:
                chosen[s1] = best_acq[1]

        for s in unassigned:
            cand = chosen.get(s)
            if cand is None:
                self._decay_pending(s)
                continue
            pend = self.pending[s]
            if pend is not None and self._dist_m(cand["court_m"], pend["court_m"]) <= self.REACQUIRE_STEP_M:
                pend["hits"] += 1
                pend["court_m"] = list(cand["court_m"])
                pend["age"] = 0
            else:
                self.pending[s] = {"court_m": list(cand["court_m"]), "hits": 1, "age": 0}
                pend = self.pending[s]
            if pend["hits"] >= self.REACQUIRE_HITS:
                assigned[s] = cand
                self.pending[s] = None

    def _acquire_cost(self, det: dict, slot: int) -> float:
        pend = self.pending[slot]
        if pend is not None and self._dist_m(det["court_m"], pend["court_m"]) <= self.REACQUIRE_STEP_M:
            return -5.0 + self._dist_m(det["court_m"], pend["court_m"])
        anchor_bias = 0.60 * abs(det["court_m"][0] - self.ANCHORS_M[slot][0])
        if self.has_lock[slot]:
            return 0.40 * self._dist_m(det["court_m"], self.state_m[slot]) + anchor_bias
        return self._dist_m(det["court_m"], self.ANCHORS_M[slot]) + anchor_bias

    def _decay_pending(self, slot: int) -> None:
        pend = self.pending[slot]
        if pend is None:
            return
        pend["age"] += 1
        if pend["age"] > 2:
            self.pending[slot] = None


def render_2d_court_canvas(
    width: int,
    height: int,
    slots: list[dict | None],
    trails_m: list[deque],
    ball_m: tuple[float, float] | None,
    ball_trail_m: deque,
    cum_dist_m: list[float],
    sec: float,
) -> np.ndarray:
    canvas = np.full((height, width, 3), (31, 21, 23), dtype=np.uint8)
    cx0, cy0 = 48, 96
    cw, ch = 520, 260
    cv2.rectangle(canvas, (cx0 - 8, cy0 - 8), (cx0 + cw + 8, cy0 + ch + 8), (65, 55, 85), -1)
    cv2.rectangle(canvas, (cx0, cy0), (cx0 + cw, cy0 + ch), (215, 91, 45), -1)
    cv2.rectangle(canvas, (cx0, cy0), (cx0 + cw, cy0 + ch), (241, 247, 251), 3)

    net_x = cx0 + cw // 2
    sv_a_x = cx0 + int(cw * 0.15)
    sv_b_x = cx0 + int(cw * 0.85)
    mid_y = cy0 + ch // 2
    cv2.line(canvas, (net_x, cy0), (net_x, cy0 + ch), (255, 255, 255), 3)
    cv2.line(canvas, (sv_a_x, cy0), (sv_a_x, cy0 + ch), (225, 235, 245), 2)
    cv2.line(canvas, (sv_b_x, cy0), (sv_b_x, cy0 + ch), (225, 235, 245), 2)
    cv2.line(canvas, (sv_a_x, mid_y), (sv_b_x, mid_y), (225, 235, 245), 2)

    def m_to_radar(xm: float, ym: float) -> tuple[int, int]:
        rx = cx0 + int(np.clip((20.0 - ym) / 20.0, 0.0, 1.0) * cw)
        ry = cy0 + int(np.clip(xm / 10.0, 0.0, 1.0) * ch)
        return rx, ry

    mm, ss = divmod(int(sec), 60)
    cv2.putText(canvas, "BASECAMP AI · PETA 2D REAL-TIME TRACKING", (cx0, 44), cv2.FONT_HERSHEY_DUPLEX, 0.68, (59, 212, 255), 1, cv2.LINE_AA)
    cv2.putText(canvas, f"{HUD_SUBTITLE}   |   Match Clock {mm:02d}:{ss:02d}", (cx0, 72), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (210, 205, 225), 1, cv2.LINE_AA)
    cv2.putText(canvas, "TIM A (Near)", (cx0 + 10, cy0 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (59, 212, 255), 2, cv2.LINE_AA)
    cv2.putText(canvas, "TIM B (Far)", (cx0 + cw - 115, cy0 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (80, 110, 255), 2, cv2.LINE_AA)

    slot_colors = [(59, 212, 255), (90, 235, 160), (60, 90, 255), (140, 130, 255)]
    slot_labels = RADAR_SLOT_LABELS

    for s in range(4):
        pts = [m_to_radar(px, py) for (px, py) in trails_m[s]]
        for k in range(1, len(pts)):
            cv2.line(canvas, pts[k - 1], pts[k], slot_colors[s], 2, cv2.LINE_AA)
        if slots[s] is not None:
            rx, ry = m_to_radar(*slots[s]["court_m"])
            cv2.circle(canvas, (rx, ry), 13, (23, 21, 31), -1, cv2.LINE_AA)
            cv2.circle(canvas, (rx, ry), 13, slot_colors[s], 3, cv2.LINE_AA)
            tag = ["A1", "A2", "B1", "B2"][s]
            cv2.putText(canvas, tag, (rx - 9, ry + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1, cv2.LINE_AA)

    b_pts = [m_to_radar(bx, by) for (bx, by) in ball_trail_m]
    for k in range(1, len(b_pts)):
        cv2.line(canvas, b_pts[k - 1], b_pts[k], (0, 255, 255), 2, cv2.LINE_AA)
    if ball_m is not None:
        bx, by = m_to_radar(*ball_m)
        cv2.circle(canvas, (bx, by), 6, (0, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(canvas, (bx, by), 7, (255, 255, 255), 1, cv2.LINE_AA)

    px0 = 600
    cv2.rectangle(canvas, (px0, cy0 - 8), (width - 28, cy0 + ch + 8), (42, 36, 58), -1)
    cv2.putText(canvas, "JARAK LARI & POSISI", (px0 + 16, cy0 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (59, 212, 255), 1, cv2.LINE_AA)
    for s in range(4):
        yy = cy0 + 58 + s * 52
        cv2.circle(canvas, (px0 + 24, yy - 5), 7, slot_colors[s], -1, cv2.LINE_AA)
        cv2.putText(canvas, slot_labels[s], (px0 + 40, yy), cv2.FONT_HERSHEY_SIMPLEX, 0.46, (245, 245, 250), 1, cv2.LINE_AA)
        dist_txt = f"{cum_dist_m[s]:.0f} m"
        zone_txt = "Net" if (slots[s] and 6.2 <= slots[s]["court_m"][1] <= 13.8) else "Back"
        cv2.putText(canvas, f"{dist_txt}  ·  {zone_txt}", (px0 + 40, yy + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (185, 181, 214), 1, cv2.LINE_AA)

    cv2.putText(
        canvas,
        f"Homography 10m x 20m (Err: {HUD_CALIB_ERR}) · Two-Stage Zoom YOLOv8n-Pose + Ball Tracker",
        (cx0, height - 28),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.44,
        (165, 160, 190),
        1,
        cv2.LINE_AA,
    )
    return canvas


class VideoPipe:
    """Writes BGR frames straight into an H.264 encoder (no lossy intermediate file)."""

    def __init__(self, path: Path, width: int, height: int, fps: float, quality: int = 20):
        cmd = [
            imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-hide_banner", "-loglevel", "error",
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width}x{height}", "-r", f"{fps:.6f}", "-i", "-",
            *h264_args(quality), "-an", str(path),
        ]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    def write(self, frame: np.ndarray) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(np.ascontiguousarray(frame).tobytes())

    def close(self) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.close()
        err = self.proc.stderr.read().decode("utf-8", "replace") if self.proc.stderr else ""
        if self.proc.wait() != 0:
            raise RuntimeError(f"Encoder video gagal: {err.strip()[-400:]}")


def _lerp_player(a: dict | None, b: dict | None, t: float) -> dict | None:
    """Player slot between two pose samples; no sliding across a re-assignment (> 2.5 m apart)."""
    if a is None or b is None:
        return a
    (ax, ay), (bx, by) = a["court_m"], b["court_m"]
    if np.hypot(bx - ax, by - ay) > 2.5:
        return a
    out = dict(a)
    out["bbox"] = [pa + (pb - pa) * t for pa, pb in zip(a["bbox"], b["bbox"])]
    out["court_m"] = [ax + (bx - ax) * t, ay + (by - ay) * t]
    ka, kb = a.get("kps"), b.get("kps")
    if ka and kb and len(ka) == len(kb):
        out["kps"] = [
            [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] if p[0] > 1 and p[1] > 1 and q[0] > 1 and q[1] > 1 else p
            for p, q in zip(ka, kb)
        ]
    return out


def render_tracking_video(
    video: Path,
    out_path: Path,
    records: list[dict],
    balls: dict[int, tuple[float, float]],
    ball_hold_frames: int,
    poly: np.ndarray,
    H_img_to_court: np.ndarray,
    progress: tuple[float, float],
    sample: tuple[int, Path] | None = None,
) -> tuple[float, tuple[int, int]]:
    """Draws the tracking overlay on EVERY frame of `video` at its own resolution: players linearly
    interpolated between the pose samples in `records`, ball from `balls` (frame -> px). Returns
    (seconds taken, frame size)."""
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    ds = w / REF_DRAW_WIDTH

    def px(v: float) -> int:
        return max(1, int(round(v * ds)))

    writer = VideoPipe(out_path, w, h, fps, quality=20)
    slot_bgr = [(59, 212, 255), (90, 235, 160), (60, 90, 255), (140, 130, 255)]
    slot_names = ["A1 Kiri", "A2 Kanan", "B1 Kiri", "B2 Kanan"]
    font = 0.36 * ds
    trail: deque[tuple[int, int, int]] = deque()
    trail_frames = int(0.9 * fps)
    # The trail only joins detections a few frames apart that move like a ball: 99% of real steps at
    # 1080p are under 90 px/frame. The track cleaning stays looser (0.12 x width) so shot detection keeps
    # the fast balls it was validated with; a long line over a missing stretch is what looked broken.
    trail_gap = 3
    from ball_tracknet import linkable  # same top-edge rule as the track cleaning

    max_step_px = 0.07 * w
    pip_w, pip_h = px(84), px(156)
    pip_x, pip_y = w - pip_w - px(14), px(48)
    last_ball: tuple[int, float, float] | None = None
    j = 0
    t0 = time.perf_counter()
    f = 0
    while True:
        ok, vis = cap.read()
        if not ok:
            break
        while j + 1 < len(records) and records[j + 1]["frame"] <= f:
            j += 1
        a = records[j] if records else None
        b = records[j + 1] if j + 1 < len(records) else None
        if a is not None and b is not None and a["frame"] <= f:
            t = (f - a["frame"]) / max(1, b["frame"] - a["frame"])
            players = [_lerp_player(pa, pb, t) for pa, pb in zip(a["players"], b["players"])]
        else:
            players = list(a["players"]) if a is not None else [None] * 4

        cv2.polylines(vis, [poly], isClosed=True, color=(255, 220, 80), thickness=px(1), lineType=cv2.LINE_AA)
        for s in range(4):
            p = players[s]
            if p is None:
                continue
            x1, y1, x2, y2 = [int(v) for v in p["bbox"]]
            col = slot_bgr[s]
            cv2.rectangle(vis, (x1, y1), (x2, y2), col, px(2))
            for ia, ib in COCO_SKELETON if p.get("kps") else []:
                kps = p["kps"]
                if ia < len(kps) and ib < len(kps):
                    pa, pb = kps[ia], kps[ib]
                    if pa[0] > 1 and pa[1] > 1 and pb[0] > 1 and pb[1] > 1:
                        cv2.line(vis, (int(pa[0]), int(pa[1])), (int(pb[0]), int(pb[1])), (255, 240, 120), px(1), cv2.LINE_AA)
            lbl = f"{slot_names[s]} · {p.get('cum_dist_m', 0.0):.0f}m"
            (tw, th), _ = cv2.getTextSize(lbl, cv2.FONT_HERSHEY_SIMPLEX, font, px(1))
            cv2.rectangle(vis, (x1, max(y1 - th - px(6), 0)), (x1 + tw + px(8), y1), (23, 21, 31), -1)
            cv2.putText(vis, lbl, (x1 + px(4), max(y1 - px(4), th)), cv2.FONT_HERSHEY_SIMPLEX, font, col, px(1), cv2.LINE_AA)

        if f in balls:
            last_ball = (f, *balls[f])
            trail.append((f, int(balls[f][0]), int(balls[f][1])))
        while trail and f - trail[0][0] > trail_frames:
            trail.popleft()
        pts = list(trail)
        for k in range(1, len(pts)):
            gap = pts[k][0] - pts[k - 1][0]
            # never draw a line across the frame between two different tracks
            if gap <= trail_gap and linkable(pts[k - 1][1:], pts[k][1:], gap, max_step_px, h):
                thick = max(1, int(k / len(pts) * 4 * ds))
                cv2.line(vis, pts[k - 1][1:], pts[k][1:], (0, 215, 255), thick, cv2.LINE_AA)
        ball = last_ball[1:] if last_ball is not None and f - last_ball[0] <= ball_hold_frames else None
        if ball is not None:
            cv2.circle(vis, (int(ball[0]), int(ball[1])), px(5), (0, 255, 255), -1, cv2.LINE_AA)
            cv2.circle(vis, (int(ball[0]), int(ball[1])), px(8), (0, 90, 255), px(1), cv2.LINE_AA)

        # Top-right mini 2D radar (blended only inside its box)
        bx0, by0, bx1, by1 = pip_x - px(4), pip_y - px(4), pip_x + pip_w + px(4), pip_y + pip_h + px(4)
        roi = vis[by0:by1, bx0:bx1]
        panel = roi.copy()
        panel[:] = (23, 21, 31)
        cv2.rectangle(panel, (px(4), px(4)), (px(4) + pip_w, px(4) + pip_h), (215, 91, 45), -1)
        vis[by0:by1, bx0:bx1] = cv2.addWeighted(panel, 0.82, roi, 0.18, 0)
        cv2.rectangle(vis, (pip_x, pip_y), (pip_x + pip_w, pip_y + pip_h), (255, 255, 255), px(1))
        cv2.line(vis, (pip_x, pip_y + pip_h // 2), (pip_x + pip_w, pip_y + pip_h // 2), (255, 255, 255), px(1))
        for s in range(4):
            if players[s] is not None:
                xm, ym = players[s]["court_m"]
                cv2.circle(
                    vis,
                    (pip_x + int(np.clip(xm / 10.0, 0, 1) * pip_w), pip_y + int(np.clip(ym / 20.0, 0, 1) * pip_h)),
                    px(4), slot_bgr[s], -1, cv2.LINE_AA,
                )
        if ball is not None:
            bm_x, bm_y = px_to_court(H_img_to_court, ball[0], max(ball[1], BALL_Y_FLOOR))
            cv2.circle(
                vis,
                (pip_x + int(np.clip(bm_x / 10.0, 0, 1) * pip_w), pip_y + int(np.clip(bm_y / 20.0, 0, 1) * pip_h)),
                px(3), (0, 255, 255), -1, cv2.LINE_AA,
            )

        writer.write(vis)
        if sample is not None and f == sample[0]:
            cv2.imwrite(str(sample[1]), vis)
        f += 1
        if f % 300 == 0 or f == total:
            el = time.perf_counter() - t0
            lo, hi = progress
            pct = lo + (hi - lo) * f / max(total, 1)
            print(f"Progress: {f}/{total} ({pct:.1f}%) | render {f / max(el, 1e-6):.0f} fps {w}x{h}", flush=True)
    cap.release()
    writer.close()
    return time.perf_counter() - t0, (w, h)


def main(job_dir: str | None = None):
    # Default = original PoC paths; job mode = everything inside poc-ai/jobs/<id>/.
    out_dir, full_video, calib_path = OUT_DIR, FULL_VIDEO, CALIB_PATH
    out_track_mp4, out_2d_mp4 = PUBLIC_DIR / "match_tracking.mp4", PUBLIC_DIR / "match_2d.mp4"
    tracks_path = OUT_DIR / "full_match_tracks.json"
    pose_model = POSE_MODEL_PATH
    if job_dir:
        global HUD_SUBTITLE, HUD_CALIB_ERR, RADAR_SLOT_LABELS
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from job_common import ensure_pose_model, load_job, pick_device

        job, P = load_job(job_dir)
        if not P.calibration.exists():
            raise FileNotFoundError("Kalibrasi belum disimpan. Selesaikan langkah kalibrasi dulu.")
        out_dir, full_video, calib_path = P.root, P.clip, P.calibration
        out_track_mp4, out_2d_mp4, tracks_path = P.tracking_mp4, P.radar_mp4, P.tracks
        P.media.mkdir(parents=True, exist_ok=True)
        pose_model = ensure_pose_model()
        calib_job = json.loads(calib_path.read_text(encoding="utf-8"))
        device = pick_device()
        apply_geometry(calib_job["geometry"], device)
        HUD_SUBTITLE = " · ".join(x for x in (job.get("venue"), job.get("court")) if x) or "Basecamp Padel"
        HUD_CALIB_ERR = f"{calib_job['mean_reprojection_error_m']:.2f}m"
        names = (job.get("players") or [])[:4]
        RADAR_SLOT_LABELS = [
            (names[i] if i < len(names) and names[i] else d)[:16]
            for i, d in enumerate(["A1 (Kiri)", "A2 (Kanan)", "B1 (Kiri)", "B2 (Kanan)"])
        ]
        print(f"Device: {device} | crop jauh={calib_job['geometry']['far_crop']} | near_y0={NEAR_Y0}", flush=True)

    out_dir.mkdir(parents=True, exist_ok=True)
    out_track_mp4.parent.mkdir(parents=True, exist_ok=True)
    calib = json.loads(calib_path.read_text(encoding="utf-8"))
    H_img_to_court = np.array(calib["H_img_to_court"], dtype=np.float64)
    poly = np.array(calib["visible_polygon"], dtype=np.int32)
    obs_top_y = int(calib["obs_bar_top_y"])

    m_pose = YOLO(str(pose_model))

    if job_dir is None:
        # Measure Two-Stage Zoom YOLOv8n-Pose on 32 active rally frames from single_match_bench_45s.mp4
        cap_b = cv2.VideoCapture(str(BENCH_VIDEO))
        b_frames = [cap_b.read()[1] for _ in range(32)]
        cap_b.release()
        detect_two_stage_pose(m_pose, b_frames[0], poly, H_img_to_court, obs_top_y)
        t0 = time.perf_counter()
        two_stage_counts = [
            len(detect_two_stage_pose(m_pose, bf, poly, H_img_to_court, obs_top_y))
            for bf in b_frames
        ]
        ms_two_stage = (time.perf_counter() - t0) / len(b_frames) * 1000.0
        recall_two_stage = round(float(np.mean([min(c, 4) / 4.0 for c in two_stage_counts]) * 100.0), 1)
        print(f"Two-Stage Zoom YOLOv8n-Pose verified: {ms_two_stage:.1f} ms/frame | 4-player recall={recall_two_stage}%")
    else:
        ms_two_stage, recall_two_stage = None, None

    print("=== Running Full Single-Match Tracking & Rendering ===", flush=True)

    # Ball: TrackNetV3 pre-pass over every frame (job mode), the colour-blob tracker otherwise.
    # The colour tracker locks onto skin/clothes/turf glare and onto balls held between points
    # (92% of frames "with ball" on a phone recording); TrackNet sees the ball flying over 8 frames.
    # POC_BALL=color forces the old tracker.
    ball_by_frame: dict[int, tuple[float, float, float]] | None = None
    loop_progress = (0.0, 100.0)
    if job_dir:
        import ball_tracknet

        if os.environ.get("POC_BALL", "").strip().lower() == "color":
            print("Bola: pelacak warna (POC_BALL=color)", flush=True)
        elif not ball_tracknet.tracknet_available():
            print(f"PERINGATAN: {ball_tracknet.TRACKNET_PATH} tidak ada, bola memakai pelacak warna lama (kurang akurat).", flush=True)
        else:
            print("Bola: TrackNetV3 (pra-proses semua frame) ...", flush=True)
            ball_res = ball_tracknet.track_ball(full_video, device=device, progress_range=(0.0, 45.0))
            ball_by_frame = ball_tracknet.clean_track(
                ball_res["frames"],
                max_jump_px=0.12 * ball_res["width"],
                frame_h=ball_res["height"],
                court_poly=poly,
                side_margin_px=0.15 * FAR_WIDTH_PX,
            )
            n_all = len(ball_res["frames"])
            print(
                f"Bola TrackNet: {len(ball_by_frame)}/{n_all} frame ({len(ball_by_frame) / max(1, n_all):.0%}) "
                f"dalam {ball_res['elapsedSec']} dtk",
                flush=True,
            )
            kept = [row for row in ball_res["frames"] if row[0] in ball_by_frame]
            P.ball_track.write_text(json.dumps({**ball_res, "frames": kept}), encoding="utf-8")
            loop_progress = (45.0, 100.0)
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
    bg_bgr = compute_background_median(full_video, n_samples=45) if ball_by_frame is None else None
    # Analysis loop, then the tracking video render pass
    lo, hi = loop_progress
    loop_progress, render_progress = (lo, lo + (hi - lo) * 0.6), (lo + (hi - lo) * 0.6, hi)

    cap = cv2.VideoCapture(str(full_video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    # Analysis loop (ball continuity, 2D radar video) at ~15 fps and pose at ~3 fps whatever the source fps
    # (30 fps -> every 2nd / 10th frame); the tracking video is drawn afterwards on every frame.
    render_step = max(1, int(round(fps / 15.0)))
    pose_stride = render_step * max(1, int(round(fps / 3.0 / render_step)))
    out_fps = fps / render_step
    raw_track_avi = out_dir / "temp_tracking.mp4"
    raw_2d_avi = out_dir / "temp_2d.mp4"
    vw_2d = VideoPipe(raw_2d_avi, RADAR_SIZE[0], RADAR_SIZE[1], out_fps, quality=23)
    loop_balls: dict[int, tuple[float, float]] = {}

    stabilizer = FourSlotStabilizer()
    current_slots = [None, None, None, None]
    cum_dist_m = [0.0, 0.0, 0.0, 0.0]
    prev_pos_m = [None, None, None, None]
    trails_m = [deque(maxlen=22) for _ in range(4)]
    ball_trail_px = deque(maxlen=14)
    ball_trail_m = deque(maxlen=18)

    records = []
    prev_frame = None
    last_ball_px = None
    pending_ball = None
    pending_miss = 0
    ball_miss_streak = 0
    latest_ball_for_record = None
    latest_ball_m_for_record = None

    t_start = time.perf_counter()
    frame_idx = 0

    def report() -> None:
        if frame_idx % 300 == 0 or frame_idx == total_frames:
            elapsed = time.perf_counter() - t_start
            lo, hi = loop_progress
            pct = lo + (hi - lo) * frame_idx / max(total_frames, 1)
            print(
                f"Progress: {frame_idx}/{total_frames} ({pct:.1f}%) | analisis {frame_idx / max(elapsed, 1e-6):.0f} fps {w}x{h}"
                f" | elapsed={elapsed:.1f}s | dist={[round(d, 1) for d in cum_dist_m]}",
                flush=True,
            )

    while True:
        if frame_idx % render_step:  # skipped frame: decode only, no copy out
            if not cap.grab():
                break
            frame_idx += 1
            report()
            continue
        ok, frame = cap.read()
        if not ok:
            break

        # ~15 fps analysis frame
        sec = round(frame_idx / fps, 3)

        ball_m = None
        ball = None
        if ball_by_frame is not None:
            # TrackNet track (already continuity-filtered); this loop skips frames, so also take
            # the skipped neighbour
            ball = next((ball_by_frame[f] for f in range(frame_idx, frame_idx + render_step) if f in ball_by_frame), None)
            raw_ball = None
        else:
            # Ball detection @ 15 fps (~2ms)
            raw_ball = detect_yellow_moving_ball(frame, bg_bgr, prev_frame, obs_top_y, last_ball_px)
            prev_frame = frame
        # Continuity gate: accept a candidate only if it continues the live track (<=130px) or
        # confirms last frame's pending candidate (<=90px). Isolated yellow blobs are rejected.
        if raw_ball is not None:
            rx_, ry_ = raw_ball[0], raw_ball[1]
            near_last = last_ball_px is not None and np.hypot(rx_ - last_ball_px[0], ry_ - last_ball_px[1]) <= 130.0 * BALL_SCALE
            near_pend = pending_ball is not None and np.hypot(rx_ - pending_ball[0], ry_ - pending_ball[1]) <= 90.0 * BALL_SCALE
            if near_last or near_pend:
                ball = raw_ball
                if not near_last:  # confirmed a new track -> do not connect it to the old one
                    ball_trail_px.clear()
                    ball_trail_m.clear()
                pending_ball = None
                pending_miss = 0
            else:
                pending_ball = (rx_, ry_)
                pending_miss = 0
        elif ball_by_frame is None:
            pending_miss += 1
            if pending_miss > 2:
                pending_ball = None
        if ball is not None:
            bx, by, bconf = ball
            last_ball_px = (bx, by)
            ball_miss_streak = 0
            ball_trail_px.append((int(bx), int(by)))
            bm_x, bm_y = px_to_court(H_img_to_court, bx, max(by, BALL_Y_FLOOR))
            ball_m = (round(bm_x, 2), round(bm_y, 2))
            ball_trail_m.append(ball_m)
            latest_ball_for_record = [bx, by, bconf]
            latest_ball_m_for_record = list(ball_m)
            loop_balls[frame_idx] = (bx, by)
        else:
            ball_miss_streak += 1
            if ball_miss_streak > 6:
                last_ball_px = None
                if ball_miss_streak > 10:
                    ball_trail_px.clear()

        # Two-Stage Pose & 4-Player Tracking @ 3.0 fps (every 10th raw frame)
        if frame_idx % pose_stride == 0:
            dets = detect_two_stage_pose(m_pose, frame, poly, H_img_to_court, obs_top_y)
            current_slots = stabilizer.update(dets)
            for s in range(4):
                if current_slots[s] is not None and not current_slots[s]["interpolated"]:
                    cm = current_slots[s]["court_m"]
                    # Anchor-based deadband: only count movement once it exceeds the noise floor
                    # (larger for far-court players), then re-anchor. Teleports re-anchor without counting.
                    min_step = 0.30 if s >= 2 else 0.12
                    if prev_pos_m[s] is None:
                        prev_pos_m[s] = cm
                    else:
                        step_d = float(np.hypot(cm[0] - prev_pos_m[s][0], cm[1] - prev_pos_m[s][1]))
                        if step_d >= min_step:
                            if step_d <= 1.8:
                                cum_dist_m[s] += step_d
                            prev_pos_m[s] = cm
                    trails_m[s].append(cm)

            records.append({
                "frame": frame_idx,
                "sec": sec,
                "ball_px": latest_ball_for_record,
                "ball_m": latest_ball_m_for_record,
                "players": [
                    {
                        "slot": s,
                        "court_m": current_slots[s]["court_m"],
                        "bbox": current_slots[s]["bbox"],
                        "kps": current_slots[s]["kps"],
                        "interpolated": current_slots[s]["interpolated"],
                        "cum_dist_m": round(cum_dist_m[s], 2),
                    }
                    if current_slots[s] is not None
                    else None
                    for s in range(4)
                ],
            })
            latest_ball_for_record = None
            latest_ball_m_for_record = None

        rad_frame = render_2d_court_canvas(*RADAR_SIZE, current_slots, trails_m, ball_m, ball_trail_m, cum_dist_m, sec)
        vw_2d.write(rad_frame)

        if job_dir is None and frame_idx == 10800:  # 06:00 active rally screenshot
            cv2.imwrite(str(OUT_DIR / "sample_2d_radar_frame.jpg"), rad_frame)

        frame_idx += 1
        report()

    cap.release()
    vw_2d.close()
    proc_sec = time.perf_counter() - t_start
    rss_mb = round(psutil.Process().memory_info().rss / (1024 * 1024), 1)

    print("=== Render video tracking (resolusi & fps asli) ===", flush=True)
    if ball_by_frame is not None:
        draw_balls, hold = {f: (b[0], b[1]) for f, b in ball_by_frame.items()}, 0
    else:
        draw_balls, hold = loop_balls, render_step - 1
    render_sec, track_size = render_tracking_video(
        full_video, raw_track_avi, records, draw_balls, hold, poly, H_img_to_court, render_progress,
        sample=(10800, OUT_DIR / "sample_ai_padel_coach_frame.jpg") if job_dir is None else None,
    )

    print("=== Muxing H.264 + Original Audio for Web Playback ===", flush=True)
    ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()

    for src_tmp, dst_mp4 in [(raw_track_avi, out_track_mp4), (raw_2d_avi, out_2d_mp4)]:
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i", str(src_tmp),
                "-i", str(full_video),
                "-map", "0:v:0",
                "-map", "1:a:0?",
                "-c:v", "copy",
                "-c:a", "copy",
                "-movflags", "+faststart",
                "-shortest",
                str(dst_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        src_tmp.unlink(missing_ok=True)

    summary = {
        "video_duration_sec": round(total_frames / fps, 2),
        "raw_total_frames": total_frames,
        "pose_sampled_frames": len(records),
        "rendered_fps": round(fps, 3),
        "tracking_video_size": list(track_size),
        "radar_fps": out_fps,
        "full_match_processing_sec": round(proc_sec, 2),
        "render_sec": round(render_sec, 2),
        "peak_rss_mb": rss_mb,
        "two_stage_pose_ms_per_frame": round(ms_two_stage, 1) if ms_two_stage is not None else None,
        "two_stage_4player_recall_pct": recall_two_stage,
        "cumulative_distance_m": [round(d, 1) for d in cum_dist_m],
        "ball_detector": "tracknetv3" if ball_by_frame is not None else "color",
        "tracking_video_mb": round(out_track_mp4.stat().st_size / (1024 * 1024), 2),
        "radar_2d_video_mb": round(out_2d_mp4.stat().st_size / (1024 * 1024), 2),
        "records": records,
    }
    tracks_path.write_text(json.dumps(summary) + "\n")
    if job_dir:
        print("DONE! Tracking summary:", {k: v for k, v in summary.items() if k != "records"}, flush=True)
        return

    bench_file = OUT_DIR / "model_benchmarks.json"
    bench = json.loads(bench_file.read_text()) if bench_file.exists() else {}
    bench.setdefault("submodels_cpu_benchmark", {})["two_stage_zoom_yolov8n_pose_poc"] = {
        "ms_per_frame": round(ms_two_stage, 1),
        "fps": round(1000.0 / ms_two_stage, 2),
        "four_players_recall_pct": recall_two_stage,
        "note": "Near ROI (imgsz=480) + 2x Far-Court Zoom Crop (imgsz=544) recovers small far-court players behind net with 17 COCO pose joints.",
    }
    bench["full_match_execution"] = {k: v for k, v in summary.items() if k != "records"}
    bench_file.write_text(json.dumps(bench, indent=2) + "\n")
    print("DONE! Full match summary:", bench["full_match_execution"], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", help="Job folder (poc-ai/jobs/<id>); omit to rerun the original PoC match")
    args = parser.parse_args()
    main(args.job)
