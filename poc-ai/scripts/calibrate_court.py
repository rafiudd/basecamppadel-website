#!/usr/bin/env python3
"""
Calibrates the exact 2D projective homography (Image Pixels <-> 10m x 20m Padel Court)
for Basecamp Padel @ Padel Hubz Court 2 (`854x480`), accounting for the back-glass eye-level
camera mount and the bottom OBS scoreboard bar (y >= 397).

Outputs:
- `poc-ai/configs/court_keypoints.json`: 12 canonical keypoints `k1..k12` expected by `OmarhAhmed/ai-padel-coach`
- `poc-ai/configs/court_calibration.json`: full `H_img_to_court`, `H_court_to_img`, visible court polygon,
  and reprojection error in meters.
- `poc-ai/outputs/calibration_verified.jpg`: visual overlay of projected meter grid & court lines.

Job mode (`--job poc-ai/jobs/<id>`): reads the points clicked in the website calibration editor
from job.json, derives the visible court polygon and all crop/threshold geometry automatically, and
writes `<job>/calibration.json` + `<job>/calibration_preview.jpg`.
"""
import argparse
import json
import sys
from pathlib import Path
import cv2
import numpy as np


def main():
    img = cv2.imread("poc-ai/outputs/keyframes_scan/t_1740s_29m00s.jpg")
    if img is None:
        raise FileNotFoundError("Reference frame not found")
    h, w = img.shape[:2]

    # Ground-truth visible correspondences: (u_px, v_px) <-> (x_meters [0..10], y_meters [0..20])
    # y_m = 0.0 is Far Baseline, y_m = 3.0 is Far Service Line, y_m = 10.0 is Net,
    # y_m = 17.0 is Near Service Line, y_m = 20.0 is Near Baseline (camera mount wall).
    correspondences = [
        # Far baseline corners (k11, k12) & midpoint
        ((256.0, 222.0), (0.0, 0.0)),
        ((430.0, 222.0), (5.0, 0.0)),
        ((603.0, 222.0), (10.0, 0.0)),
        # Far service line (3.0m from far baseline)
        ((228.0, 231.0), (0.0, 3.0)),
        ((431.0, 231.0), (5.0, 3.0)),
        ((633.0, 231.0), (10.0, 3.0)),
        # Net ground line (10.0m) -> k6, center_net, k7
        ((115.0, 267.0), (0.0, 10.0)),
        ((436.0, 267.0), (5.0, 10.0)),
        ((758.0, 267.0), (10.0, 10.0)),
        # Near sideline intersections at image edges (~13.2m from far baseline) & center line
        ((0.0, 304.0), (0.0, 13.2)),
        ((441.0, 301.0), (5.0, 13.2)),
        ((854.0, 298.0), (10.0, 13.2)),
        # Near service line / foreground court floor right above OBS bar (~16.8m)
        ((449.0, 396.0), (5.0, 16.8)),
    ]

    img_pts = np.array([p[0] for p in correspondences], dtype=np.float64)
    court_pts = np.array([p[1] for p in correspondences], dtype=np.float64)

    H_img_to_court, _ = cv2.findHomography(img_pts, court_pts, method=0)
    H_court_to_img = np.linalg.inv(H_img_to_court)

    def court_to_px(xm: float, ym: float) -> list[float]:
        v = H_court_to_img @ np.array([xm, ym, 1.0])
        v = v / v[2]
        return [round(float(v[0]), 2), round(float(v[1]), 2)]

    def px_to_court(u: float, v_px: float) -> tuple[float, float]:
        c = H_img_to_court @ np.array([u, v_px, 1.0])
        c = c / c[2]
        return float(c[0]), float(c[1])

    # Evaluate reprojection error in meters on all calibration points
    errors_m = []
    for (u, v_px), (xm, ym) in correspondences:
        px_m, py_m = px_to_court(u, v_px)
        errors_m.append(float(np.hypot(px_m - xm, py_m - ym)))

    # Canonical 12 keypoints k1..k12 in exact order expected by OmarhAhmed/ai-padel-coach:
    # k1(0,20), k2(10,20), k3(0,17), k4(5,17), k5(10,17), k6(0,10), k7(10,10),
    # k8(0,3), k9(5,3), k10(10,3), k11(0,0), k12(10,0)
    canonical_meters = [
        (0.0, 20.0),   # k1
        (10.0, 20.0),  # k2
        (0.0, 17.0),   # k3
        (5.0, 17.0),   # k4
        (10.0, 17.0),  # k5
        (0.0, 10.0),   # k6
        (10.0, 10.0),  # k7
        (0.0, 3.0),    # k8
        (5.0, 3.0),    # k9
        (10.0, 3.0),   # k10
        (0.0, 0.0),    # k11
        (10.0, 0.0),   # k12
    ]
    keypoints_12 = [court_to_px(xm, ym) for xm, ym in canonical_meters]

    # Visible playable polygon on 854x480 frame (excludes chairs on side courts & bottom OBS bar y>=398)
    visible_polygon = [
        [242, 212],  # top-left far glass margin
        [618, 212],  # top-right far glass margin
        [770, 266],  # right net post base
        [853, 296],  # right foreground wall
        [853, 397],  # bottom-right above OBS bar
        [0, 397],    # bottom-left above OBS bar
        [0, 302],    # left foreground wall
        [105, 266],  # left net post base
    ]

    Path("poc-ai/configs").mkdir(parents=True, exist_ok=True)
    Path("poc-ai/configs/court_keypoints.json").write_text(json.dumps(keypoints_12, indent=2) + "\n")
    calib = {
        "resolution": [w, h],
        "obs_bar_top_y": 397,
        "mean_reprojection_error_m": round(float(np.mean(errors_m)), 4),
        "max_reprojection_error_m": round(float(np.max(errors_m)), 4),
        "H_img_to_court": H_img_to_court.tolist(),
        "H_court_to_img": H_court_to_img.tolist(),
        "keypoints_12": keypoints_12,
        "visible_polygon": visible_polygon,
    }
    Path("poc-ai/configs/court_calibration.json").write_text(json.dumps(calib, indent=2) + "\n")

    # Draw verification overlay
    vis = img.copy()
    poly_np = np.array(visible_polygon, dtype=np.int32)
    cv2.polylines(vis, [poly_np], isClosed=True, color=(0, 255, 255), thickness=2)

    # Draw meter grid (every 2m in y from 0..17m, x in 0, 5, 10m)
    for ym in [0, 3, 6, 10, 14, 16.8]:
        p1 = tuple(int(round(v)) for v in court_to_px(0.0, ym))
        p2 = tuple(int(round(v)) for v in court_to_px(10.0, ym))
        cv2.line(vis, p1, p2, (0, 255, 0), 2)
        pm = tuple(int(round(v)) for v in court_to_px(5.0, ym))
        cv2.putText(vis, f"y={ym}m", (pm[0] + 6, pm[1] - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 255, 0), 1)

    for xm in [0.0, 5.0, 10.0]:
        p1 = tuple(int(round(v)) for v in court_to_px(xm, 0.0))
        p2 = tuple(int(round(v)) for v in court_to_px(xm, 16.8))
        cv2.line(vis, p1, p2, (255, 120, 0), 2)

    out_img = Path("poc-ai/outputs/calibration_verified.jpg")
    cv2.imwrite(str(out_img), vis)
    print(f"Mean reprojection error: {calib['mean_reprojection_error_m']} m (max {calib['max_reprojection_error_m']} m)")
    print("Saved -> poc-ai/configs/court_keypoints.json & calibration_verified.jpg")


def run_job(job_dir: str) -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from job_common import auto_visible_polygon, derive_geometry, load_job, orient_homography, project, write_json

    job, P = load_job(job_dir)
    img = cv2.imread(str(P.ref_frame))
    if img is None:
        raise FileNotFoundError("Frame referensi belum ada. Jalankan langkah 'Ambil video' dulu.")
    h, w = img.shape[:2]

    calib_in = job.get("calibration") or {}
    points = calib_in.get("points") or []
    if len(points) < 4:
        raise ValueError("Butuh minimal 4 titik lapangan untuk kalibrasi (disarankan 6 atau lebih).")
    obs_top_y = int(calib_in.get("obsBarTopY") or h)
    obs_top_y = int(np.clip(obs_top_y, int(h * 0.4), h))

    img_pts = np.array([p["px"] for p in points], dtype=np.float64)
    court_pts = np.array([p["m"] for p in points], dtype=np.float64)
    H_img_to_court, _ = cv2.findHomography(img_pts, court_pts, method=0)
    if H_img_to_court is None:
        raise ValueError("Homografi gagal dihitung. Cek lagi titiknya (jangan semua di satu garis).")
    H_court_to_img = orient_homography(np.linalg.inv(H_img_to_court), court_pts)

    def px_to_court(u: float, v_px: float) -> tuple[float, float]:
        c = H_img_to_court @ np.array([u, v_px, 1.0])
        c = c / c[2]
        return float(c[0]), float(c[1])

    errors_m = []
    for p in points:
        xm, ym = px_to_court(*p["px"])
        errors_m.append(float(np.hypot(xm - p["m"][0], ym - p["m"][1])))

    geometry = derive_geometry(H_court_to_img, w, h, obs_top_y)
    polygon = auto_visible_polygon(H_court_to_img, w, obs_top_y)

    calib = {
        "resolution": [w, h],
        "obs_bar_top_y": obs_top_y,
        "mean_reprojection_error_m": round(float(np.mean(errors_m)), 4),
        "max_reprojection_error_m": round(float(np.max(errors_m)), 4),
        "point_count": len(points),
        "H_img_to_court": H_img_to_court.tolist(),
        "H_court_to_img": H_court_to_img.tolist(),
        "visible_polygon": polygon,
        "geometry": geometry,
    }
    write_json(P.calibration, calib)

    # Preview: court lines, analysed area, far-court zoom crop, near ROI and score-bar cut-off.
    vis = img.copy()
    ds = w / 854.0  # line widths / text sized for 480p, scaled to the frame

    def t(v: float) -> int:
        return max(1, int(round(v * ds)))

    def line_m(a, b, color, thick=2):
        pa, pb = project(H_court_to_img, *a), project(H_court_to_img, *b)
        if pa and pb:
            cv2.line(vis, (int(pa[0]), int(pa[1])), (int(pb[0]), int(pb[1])), color, t(thick), cv2.LINE_AA)

    for ym in (0.0, 3.05, 10.0, 16.95, 20.0):
        line_m((0.0, ym), (10.0, ym), (0, 255, 0), 3 if ym == 10.0 else 2)
    line_m((0.0, 0.0), (0.0, 20.0), (255, 140, 0))
    line_m((10.0, 0.0), (10.0, 20.0), (255, 140, 0))
    line_m((5.0, 3.05), (5.0, 16.95), (255, 140, 0))
    cv2.polylines(vis, [np.array(polygon, dtype=np.int32)], True, (0, 255, 255), t(1), cv2.LINE_AA)
    fx0, fy0, fx1, fy1 = geometry["far_crop"]
    cv2.rectangle(vis, (fx0, fy0), (fx1, fy1), (255, 0, 255), t(2))
    cv2.putText(vis, "zoom lapangan jauh", (fx0 + t(4), max(fy0 - t(6), t(12))), cv2.FONT_HERSHEY_SIMPLEX, 0.45 * ds, (255, 0, 255), t(1), cv2.LINE_AA)
    cv2.line(vis, (0, geometry["near_y0"]), (w, geometry["near_y0"]), (255, 255, 255), t(1), cv2.LINE_AA)
    cv2.line(vis, (0, obs_top_y - 1), (w, obs_top_y - 1), (60, 60, 255), t(2))
    for p in points:
        cv2.circle(vis, (int(p["px"][0]), int(p["px"][1])), t(5), (60, 60, 255), -1, cv2.LINE_AA)
    cv2.imwrite(str(P.calibration_preview), vis, [int(cv2.IMWRITE_JPEG_QUALITY), 90])

    print(
        f"Kalibrasi OK: {len(points)} titik, error rata-rata {calib['mean_reprojection_error_m']} m "
        f"(maks {calib['max_reprojection_error_m']} m). Crop jauh={geometry['far_crop']}",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", help="Job folder (poc-ai/jobs/<id>); omit to rerun the original PoC calibration")
    args = parser.parse_args()
    if args.job:
        run_job(args.job)
    else:
        main()
