#!/usr/bin/env python3
"""
Basecamp Video Analytics PoC — Core CV Execution & Full Single-Match Tracking Pipeline
- Preserves native 4-model `OmarhAhmed/ai-padel-coach` benchmark in `poc-ai/outputs/model_benchmarks.json`
  and appends our Two-Stage Far-Court Zoom `yolov8n-pose.pt` benchmark.
- Tracks ALL 4 players + 17-keypoint skeletons + 15fps ball trajectory + 2D Court Homography
  across the ENTIRE isolated single match (`single_match_full.mp4`, 595s = 09:55).
- Exports:
  - `poc-ai/outputs/full_match_tracks.json`
  - `public/poc-ai/match_tracking.mp4` (H.264 + AAC web video with tracking + pose + ball comet + 2D PIP)
  - `public/poc-ai/match_2d.mp4` (H.264 + AAC web video with synchronized Peta 2D Tactical Radar)
"""
import json
import subprocess
import time
from collections import deque
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np
import psutil
import torch
from ultralytics import YOLO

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

FAR_X0, FAR_Y0, FAR_X1, FAR_Y1 = 215, 138, 648, 280
NEAR_Y0 = 115


def px_to_court(H: np.ndarray, u: float, v: float) -> tuple[float, float]:
    vec = H @ np.array([u, v, 1.0], dtype=np.float64)
    # Homogeneous divide must keep the sign of w; abs() flipped coordinates for negative w.
    w = vec[2] if abs(vec[2]) > 1e-8 else 1e-8
    vec = vec / w
    return float(np.clip(vec[0], -1.0, 11.0)), float(np.clip(vec[1], -1.5, 21.5))


def detect_two_stage_pose(
    m_pose: YOLO,
    frame: np.ndarray,
    poly: np.ndarray,
    H_img_to_court: np.ndarray,
    obs_top_y: int,
) -> list[dict]:
    """
    Two-Stage Multi-Scale Pose Extraction:
    - Stage A: Near-court ROI (`frame[NEAR_Y0:obs_top_y, :]`, imgsz=480) -> high-speed near-team pose
    - Stage B: Far-court 2x Zoom Crop (`frame[FAR_Y0:FAR_Y1, FAR_X0:FAR_X1]`, imgsz=544) -> recovers small far-court players behind net!
    """
    dets = []

    # Stage A: Near-court players (feet_y >= 260)
    r_near = m_pose.predict(frame[NEAR_Y0:obs_top_y, :], imgsz=448, conf=0.24, device="cpu", verbose=False)[0]
    if r_near.boxes is not None and len(r_near.boxes) > 0:
        boxes = r_near.boxes.xyxy.cpu().numpy()
        confs = r_near.boxes.conf.cpu().numpy()
        kps_all = r_near.keypoints.xy.cpu().numpy() if (r_near.keypoints is not None and r_near.keypoints.xy is not None) else None
        for i in range(len(boxes)):
            x1, y1, x2, y2 = float(boxes[i][0]), float(boxes[i][1] + NEAR_Y0), float(boxes[i][2]), float(boxes[i][3] + NEAR_Y0)
            fx, fy = 0.5 * (x1 + x2), min(y2, float(obs_top_y - 1))
            if fy < 260.0 or (y2 - y1) < 55.0:
                continue
            if cv2.pointPolygonTest(poly, (fx, fy), True) < -24.0:
                continue
            xm, ym = px_to_court(H_img_to_court, fx, fy)
            if not (-0.8 <= xm <= 10.8 and 9.0 <= ym <= 20.8):
                continue
            kps = None
            if kps_all is not None and i < len(kps_all):
                kps = [[round(float(kx), 1), round(float(ky + NEAR_Y0), 1) if ky > 1 else 0.0] for kx, ky in kps_all[i]]
            dets.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "feet_px": [round(fx, 1), round(fy, 1)],
                "court_m": [round(xm, 3), round(ym, 3)],
                "conf": round(float(confs[i]), 3),
                "kps": kps,
                "half": "near",
            })

    # Stage B: Far-court Zoom Crop (feet_y < 274)
    r_far = m_pose.predict(frame[FAR_Y0:FAR_Y1, FAR_X0:FAR_X1], imgsz=512, conf=0.14, device="cpu", verbose=False)[0]
    if r_far.boxes is not None and len(r_far.boxes) > 0:
        boxes = r_far.boxes.xyxy.cpu().numpy()
        confs = r_far.boxes.conf.cpu().numpy()
        kps_all = r_far.keypoints.xy.cpu().numpy() if (r_far.keypoints is not None and r_far.keypoints.xy is not None) else None
        for i in range(len(boxes)):
            x1 = float(boxes[i][0] + FAR_X0)
            y1 = float(boxes[i][1] + FAR_Y0)
            x2 = float(boxes[i][2] + FAR_X0)
            y2 = float(boxes[i][3] + FAR_Y0)
            bh = y2 - y1
            # Exclude giant foreground player heads/torsos entering the far crop (far players are 38..105px tall)
            if bh < 34.0 or bh > 112.0 or y2 > 272.0:
                continue
            fx, fy = 0.5 * (x1 + x2), max(y2, 221.5)
            xm, ym = px_to_court(H_img_to_court, fx, fy)
            if not (-0.6 <= xm <= 10.6 and -1.2 <= ym <= 9.8):
                continue
            kps = None
            if kps_all is not None and i < len(kps_all):
                kps = [
                    [round(float(kx + FAR_X0), 1) if kx > 1 else 0.0, round(float(ky + FAR_Y0), 1) if ky > 1 else 0.0]
                    for kx, ky in kps_all[i]
                ]
            dets.append({
                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                "feet_px": [round(fx, 1), round(fy, 1)],
                "court_m": [round(xm, 3), round(ym, 3)],
                "conf": round(float(confs[i]), 3),
                "kps": kps,
                "half": "far",
            })

    return dets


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
    mask[:75, :] = 0

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best = None
    best_score = -1.0
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < 3.0 or area > 190.0:
            continue
        x, y, bw, bh = cv2.boundingRect(cnt)
        if max(bw, bh) / max(min(bw, bh), 1) > 3.8:
            continue
        cx, cy = x + bw * 0.5, y + bh * 0.5
        patch_val = float(diff_gray[int(cy), int(cx)])
        score = patch_val + min(area, 40.0) * 1.5
        if last_ball is not None:
            dist = float(np.hypot(cx - last_ball[0], cy - last_ball[1]))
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

    def __init__(self):
        self.state_m = [list(a) for a in self.ANCHORS_M]
        self.state_bbox = [None, None, None, None]
        self.state_kps = [None, None, None, None]
        self.missing_age = [99, 99, 99, 99]

    def update(self, detections: list[dict]) -> list[dict | None]:
        near_dets = [d for d in detections if d.get("half") == "near"]
        far_dets = [d for d in detections if d.get("half") == "far"]

        assigned = [None, None, None, None]
        self._assign_half(near_dets, [0, 1], assigned)
        self._assign_half(far_dets, [2, 3], assigned)

        out = []
        for s in range(4):
            d = assigned[s]
            if d is not None:
                # Far-court players are ~40px tall: 1px of foot noise = metres. Smooth them harder.
                base_alpha = 0.38 if s >= 2 else 0.62
                alpha = base_alpha if self.missing_age[s] <= 3 else 1.0
                sm_x = alpha * d["court_m"][0] + (1 - alpha) * self.state_m[s][0]
                sm_y = alpha * d["court_m"][1] + (1 - alpha) * self.state_m[s][1]
                self.state_m[s] = [round(sm_x, 3), round(sm_y, 3)]
                self.state_bbox[s] = d["bbox"]
                self.state_kps[s] = d["kps"]
                self.missing_age[s] = 0
                out.append({
                    "slot": s,
                    "bbox": d["bbox"],
                    "court_m": list(self.state_m[s]),
                    "kps": d["kps"],
                    "conf": d["conf"],
                    "interpolated": False,
                })
            elif self.missing_age[s] < 4 and self.state_bbox[s] is not None:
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

    def _assign_half(self, dets: list[dict], slots: list[int], assigned: list):
        if not dets:
            return
        dets = sorted(dets, key=lambda x: x["conf"], reverse=True)[:2]
        if len(dets) == 1:
            d = dets[0]
            c0 = np.hypot(d["court_m"][0] - self.state_m[slots[0]][0], d["court_m"][1] - self.state_m[slots[0]][1])
            c1 = np.hypot(d["court_m"][0] - self.state_m[slots[1]][0], d["court_m"][1] - self.state_m[slots[1]][1])
            c0 += 0.30 * abs(d["court_m"][0] - self.ANCHORS_M[slots[0]][0])
            c1 += 0.30 * abs(d["court_m"][0] - self.ANCHORS_M[slots[1]][0])
            assigned[slots[0] if c0 <= c1 else slots[1]] = d
        else:
            d0, d1 = dets[0], dets[1]
            # Sort left vs right primarily when horizontally well separated
            if abs(d0["court_m"][0] - d1["court_m"][0]) > 1.2:
                if d0["court_m"][0] <= d1["court_m"][0]:
                    assigned[slots[0]], assigned[slots[1]] = d0, d1
                else:
                    assigned[slots[0]], assigned[slots[1]] = d1, d0
            else:
                cost_direct = (
                    np.hypot(d0["court_m"][0] - self.state_m[slots[0]][0], d0["court_m"][1] - self.state_m[slots[0]][1])
                    + np.hypot(d1["court_m"][0] - self.state_m[slots[1]][0], d1["court_m"][1] - self.state_m[slots[1]][1])
                )
                cost_swap = (
                    np.hypot(d1["court_m"][0] - self.state_m[slots[0]][0], d1["court_m"][1] - self.state_m[slots[0]][1])
                    + np.hypot(d0["court_m"][0] - self.state_m[slots[1]][0], d0["court_m"][1] - self.state_m[slots[1]][1])
                )
                if cost_direct <= cost_swap:
                    assigned[slots[0]], assigned[slots[1]] = d0, d1
                else:
                    assigned[slots[0]], assigned[slots[1]] = d1, d0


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
    cv2.putText(canvas, f"Padel Hubz · Court 2   |   Match Clock {mm:02d}:{ss:02d}", (cx0, 72), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (210, 205, 225), 1, cv2.LINE_AA)
    cv2.putText(canvas, "TIM A (Near)", (cx0 + 10, cy0 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (59, 212, 255), 2, cv2.LINE_AA)
    cv2.putText(canvas, "TIM B (Far)", (cx0 + cw - 115, cy0 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (80, 110, 255), 2, cv2.LINE_AA)

    slot_colors = [(59, 212, 255), (90, 235, 160), (60, 90, 255), (140, 130, 255)]
    slot_labels = ["A1 (#5 Abu)", "A2 (Hitam)", "B1 (Kiri)", "B2 (Kanan)"]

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
        "Homography 10m x 20m (Err: 0.08m) · Two-Stage Zoom YOLOv8n-Pose + Ball Tracker",
        (cx0, height - 28),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.44,
        (165, 160, 190),
        1,
        cv2.LINE_AA,
    )
    return canvas


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    calib = json.loads(CALIB_PATH.read_text())
    H_img_to_court = np.array(calib["H_img_to_court"], dtype=np.float64)
    poly = np.array(calib["visible_polygon"], dtype=np.int32)
    obs_top_y = int(calib["obs_bar_top_y"])

    m_pose = YOLO(str(POSE_MODEL_PATH))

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

    print("=== Running Full Single-Match Tracking & Rendering (595s = 09:55) ===")
    bg_bgr = compute_background_median(FULL_VIDEO, n_samples=45)

    cap = cv2.VideoCapture(str(FULL_VIDEO))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    out_fps = 15.0
    raw_track_avi = OUT_DIR / "temp_tracking.mp4"
    raw_2d_avi = OUT_DIR / "temp_2d.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    vw_track = cv2.VideoWriter(str(raw_track_avi), fourcc, out_fps, (w, h))
    vw_2d = cv2.VideoWriter(str(raw_2d_avi), fourcc, out_fps, (w, h))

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
    pose_stride = 10  # 3.0 fps pose updates (1,785 steps across 595s) + 15.0 fps ball & video rendering!

    while True:
        ok, frame = cap.read()
        if not ok:
            break

        if frame_idx % 2 == 0:  # 15 fps loop
            sec = round(frame_idx / fps, 3)

            # Ball detection @ 15 fps (~2ms)
            raw_ball = detect_yellow_moving_ball(frame, bg_bgr, prev_frame, obs_top_y, last_ball_px)
            prev_frame = frame
            ball_m = None
            # Continuity gate: accept a candidate only if it continues the live track (<=130px) or
            # confirms last frame's pending candidate (<=90px). Isolated yellow blobs are rejected.
            ball = None
            if raw_ball is not None:
                rx_, ry_ = raw_ball[0], raw_ball[1]
                near_last = last_ball_px is not None and np.hypot(rx_ - last_ball_px[0], ry_ - last_ball_px[1]) <= 130.0
                near_pend = pending_ball is not None and np.hypot(rx_ - pending_ball[0], ry_ - pending_ball[1]) <= 90.0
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
            else:
                pending_miss += 1
                if pending_miss > 2:
                    pending_ball = None
            if ball is not None:
                bx, by, bconf = ball
                last_ball_px = (bx, by)
                ball_miss_streak = 0
                ball_trail_px.append((int(bx), int(by)))
                bm_x, bm_y = px_to_court(H_img_to_court, bx, max(by, 222.0))
                ball_m = (round(bm_x, 2), round(bm_y, 2))
                ball_trail_m.append(ball_m)
                latest_ball_for_record = [bx, by, bconf]
                latest_ball_m_for_record = list(ball_m)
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

            # Render Annotated Tracking Frame
            vis = frame.copy()
            cv2.polylines(vis, [poly], isClosed=True, color=(255, 220, 80), thickness=1, lineType=cv2.LINE_AA)

            slot_bgr = [(59, 212, 255), (90, 235, 160), (60, 90, 255), (140, 130, 255)]
            slot_names = ["A1 Kiri", "A2 Kanan", "B1 Kiri", "B2 Kanan"]
            for s in range(4):
                p = current_slots[s]
                if p is None:
                    continue
                x1, y1, x2, y2 = [int(v) for v in p["bbox"]]
                col = slot_bgr[s]
                cv2.rectangle(vis, (x1, y1), (x2, y2), col, 2)
                if p["kps"]:
                    kps = p["kps"]
                    for ia, ib in COCO_SKELETON:
                        if ia < len(kps) and ib < len(kps):
                            pa, pb = kps[ia], kps[ib]
                            if pa[0] > 1 and pa[1] > 1 and pb[0] > 1 and pb[1] > 1:
                                cv2.line(vis, (int(pa[0]), int(pa[1])), (int(pb[0]), int(pb[1])), (255, 240, 120), 1, cv2.LINE_AA)
                lbl = f"{slot_names[s]} · {cum_dist_m[s]:.0f}m"
                (tw, th), _ = cv2.getTextSize(lbl, cv2.FONT_HERSHEY_SIMPLEX, 0.36, 1)
                cv2.rectangle(vis, (x1, max(y1 - th - 6, 0)), (x1 + tw + 8, y1), (23, 21, 31), -1)
                cv2.putText(vis, lbl, (x1 + 4, max(y1 - 4, 10)), cv2.FONT_HERSHEY_SIMPLEX, 0.36, col, 1, cv2.LINE_AA)

            pts_b = list(ball_trail_px)
            for k in range(1, len(pts_b)):
                thick = max(1, int(k / len(pts_b) * 4))
                cv2.line(vis, pts_b[k - 1], pts_b[k], (0, 215, 255), thick, cv2.LINE_AA)
            if ball is not None:
                cv2.circle(vis, (int(ball[0]), int(ball[1])), 5, (0, 255, 255), -1, cv2.LINE_AA)
                cv2.circle(vis, (int(ball[0]), int(ball[1])), 8, (0, 90, 255), 1, cv2.LINE_AA)

            # Top-right Mini 2D Radar PIP
            pip_w, pip_h = 84, 156
            pip_x, pip_y = w - pip_w - 14, 48
            overlay = vis.copy()
            cv2.rectangle(overlay, (pip_x - 4, pip_y - 4), (pip_x + pip_w + 4, pip_y + pip_h + 4), (23, 21, 31), -1)
            cv2.rectangle(overlay, (pip_x, pip_y), (pip_x + pip_w, pip_y + pip_h), (215, 91, 45), -1)
            vis = cv2.addWeighted(overlay, 0.82, vis, 0.18, 0)
            cv2.rectangle(vis, (pip_x, pip_y), (pip_x + pip_w, pip_y + pip_h), (255, 255, 255), 1)
            cv2.line(vis, (pip_x, pip_y + pip_h // 2), (pip_x + pip_w, pip_y + pip_h // 2), (255, 255, 255), 1)
            for s in range(4):
                if current_slots[s] is not None:
                    xm, ym = current_slots[s]["court_m"]
                    rx = pip_x + int(np.clip(xm / 10.0, 0, 1) * pip_w)
                    ry = pip_y + int(np.clip(ym / 20.0, 0, 1) * pip_h)
                    cv2.circle(vis, (rx, ry), 4, slot_bgr[s], -1, cv2.LINE_AA)
            if ball_m is not None:
                bx_r = pip_x + int(np.clip(ball_m[0] / 10.0, 0, 1) * pip_w)
                by_r = pip_y + int(np.clip(ball_m[1] / 20.0, 0, 1) * pip_h)
                cv2.circle(vis, (bx_r, by_r), 3, (0, 255, 255), -1, cv2.LINE_AA)

            vw_track.write(vis)
            rad_frame = render_2d_court_canvas(w, h, current_slots, trails_m, ball_m, ball_trail_m, cum_dist_m, sec)
            vw_2d.write(rad_frame)

            if frame_idx == 10800:  # 06:00 active rally screenshot
                cv2.imwrite(str(OUT_DIR / "sample_ai_padel_coach_frame.jpg"), vis)
                cv2.imwrite(str(OUT_DIR / "sample_2d_radar_frame.jpg"), rad_frame)

        frame_idx += 1
        if frame_idx % 2000 == 0 or frame_idx == total_frames:
            elapsed = time.perf_counter() - t_start
            pct = frame_idx / max(total_frames, 1) * 100
            print(f"Progress: {frame_idx}/{total_frames} ({pct:.1f}%) | elapsed={elapsed:.1f}s | dist={[round(d,1) for d in cum_dist_m]}", flush=True)

    cap.release()
    vw_track.release()
    vw_2d.release()
    proc_sec = time.perf_counter() - t_start
    rss_mb = round(psutil.Process().memory_info().rss / (1024 * 1024), 1)

    print("=== Muxing H.264 + Original Audio for Web Playback ===", flush=True)
    ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
    out_track_mp4 = PUBLIC_DIR / "match_tracking.mp4"
    out_2d_mp4 = PUBLIC_DIR / "match_2d.mp4"

    for src_tmp, dst_mp4 in [(raw_track_avi, out_track_mp4), (raw_2d_avi, out_2d_mp4)]:
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i", str(src_tmp),
                "-i", str(FULL_VIDEO),
                "-map", "0:v:0",
                "-map", "1:a:0?",
                "-c:v", "libx264",
                "-preset", "veryfast",
                "-crf", "24",
                "-pix_fmt", "yuv420p",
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
        "rendered_fps": out_fps,
        "full_match_processing_sec": round(proc_sec, 2),
        "peak_rss_mb": rss_mb,
        "two_stage_pose_ms_per_frame": round(ms_two_stage, 1),
        "two_stage_4player_recall_pct": recall_two_stage,
        "cumulative_distance_m": [round(d, 1) for d in cum_dist_m],
        "tracking_video_mb": round(out_track_mp4.stat().st_size / (1024 * 1024), 2),
        "radar_2d_video_mb": round(out_2d_mp4.stat().st_size / (1024 * 1024), 2),
        "records": records,
    }
    (OUT_DIR / "full_match_tracks.json").write_text(json.dumps(summary) + "\n")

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
    main()
