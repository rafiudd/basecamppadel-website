#!/usr/bin/env python3
"""
Dense pose around each hit, for the shot classifier (`shot_detection.detect(hit_pose=...)`).

The player tracks hold a pose about 3 times a second, so the pose at the moment of contact is
usually 0.1-0.2 s off and interpolated: an overhead or the racket side is easily missed. Here the
hitter alone is cropped out of the video every other frame in a short window around the hit and
run through the same pose model. That is ~10 small crops per hit instead of whole frames.

Keypoints are COCO (0 nose, 5/6 shoulders, 9/10 wrists, 11/12 hips). The classifier does not rely
on the model's left/right labels, which flip on players seen from behind; it only uses where the
wrists are relative to the body.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable

CROP_SIDE_H = 0.9   # crop reaches this many body heights left and right of the player box ...
CROP_TOP_H = 0.6    # ... above the head (raised racket arm) ...
CROP_BOTTOM_H = 0.2  # ... and below the feet
POSE_IMGSZ = 384
POSE_CONF = 0.2
KP_MIN_CONF = 0.3   # keypoints below this confidence are dropped (set to None)


def sample_hit_poses(
    video_path: str | Path,
    requests: list[dict],
    device: str,
    model_path: str | Path,
    progress: Callable[[int, int], None] | None = None,
) -> list[list[dict]]:
    """For each request {"frames": [f, ...], "bbox": [x1, y1, x2, y2]} returns the hitter's pose in
    those frames: [{"frame", "bbox", "kps": [[x, y] | None] * 17}], frames without a match left out.
    The person picked in a crop is the one closest to the expected box."""
    import cv2
    from ultralytics import YOLO

    model = YOLO(str(model_path))
    by_frame: dict[int, list[int]] = {}
    for i, rq in enumerate(requests):
        for f in rq["frames"]:
            by_frame.setdefault(int(f), []).append(i)
    out: list[list[dict]] = [[] for _ in requests]
    if not by_frame:
        return out

    cap = cv2.VideoCapture(str(video_path))
    last = max(by_frame)
    done, total = 0, len(by_frame)
    f = 0
    try:
        while f <= last:
            if f not in by_frame:
                if not cap.grab():
                    break
                f += 1
                continue
            ok, frame = cap.read()
            if not ok:
                break
            fh, fw = frame.shape[:2]
            crops, owners = [], []
            for i in by_frame[f]:
                x1, y1, x2, y2 = requests[i]["bbox"]
                h = max(8.0, y2 - y1)
                cx0 = int(max(0, x1 - CROP_SIDE_H * h))
                cy0 = int(max(0, y1 - CROP_TOP_H * h))
                cx1 = int(min(fw, x2 + CROP_SIDE_H * h))
                cy1 = int(min(fh, y2 + CROP_BOTTOM_H * h))
                if cx1 - cx0 < 16 or cy1 - cy0 < 16:
                    continue
                crops.append(frame[cy0:cy1, cx0:cx1])
                owners.append((i, cx0, cy0))
            if crops:
                results = model.predict(crops, imgsz=POSE_IMGSZ, conf=POSE_CONF, device=device, verbose=False)
                for (i, ox, oy), r in zip(owners, results):
                    best = _closest_person(r, requests[i]["bbox"], ox, oy)
                    if best is not None:
                        out[i].append({"frame": f, **best})
            f += 1
            done += 1
            if progress and done % 50 == 0:
                progress(done, total)
    finally:
        cap.release()
    return out


def _closest_person(r, bbox: list[float], ox: int, oy: int) -> dict | None:
    if r.boxes is None or len(r.boxes) == 0 or r.keypoints is None or r.keypoints.xy is None:
        return None
    boxes = r.boxes.xyxy.cpu().numpy()
    kxy = r.keypoints.xy.cpu().numpy()
    kcf = r.keypoints.conf.cpu().numpy() if r.keypoints.conf is not None else None
    ex1, ey1, ex2, ey2 = bbox
    ecx, ecy, eh = (ex1 + ex2) / 2.0, (ey1 + ey2) / 2.0, max(8.0, ey2 - ey1)
    best, best_d = None, 0.8  # centre within 0.8 body heights of where the tracker had the player
    for j, b in enumerate(boxes):
        x1, y1, x2, y2 = b[0] + ox, b[1] + oy, b[2] + ox, b[3] + oy
        d = ((((x1 + x2) / 2.0 - ecx) ** 2 + ((y1 + y2) / 2.0 - ecy) ** 2) ** 0.5) / eh
        if d < best_d:
            best_d = d
            kps = []
            for k in range(len(kxy[j])):
                ok = kcf is None or kcf[j][k] >= KP_MIN_CONF
                kx, ky = float(kxy[j][k][0]), float(kxy[j][k][1])
                kps.append([round(kx + ox, 1), round(ky + oy, 1)] if ok and kx > 0 and ky > 0 else None)
            best = {"bbox": [round(float(v), 1) for v in (x1, y1, x2, y2)], "kps": kps}
    return best
