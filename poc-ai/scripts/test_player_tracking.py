#!/usr/bin/env python3
"""Unit tests for court geometry margins, detection filtering, and FourSlotStabilizer."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import job_common  # noqa: E402
import run_padel_coach_poc as tracker  # noqa: E402


def _det(x: float, y: float, half: str = "near", conf: float = 0.75, bbox: list[float] | None = None) -> dict:
    if bbox is None:
        # Synthetic distinct boxes positioned by (x, y)
        cx = x * 80.0 + 40.0
        cy = y * 20.0 + 20.0
        bbox = [cx - 25.0, cy - 100.0, cx + 25.0, cy]
    return {
        "bbox": bbox,
        "feet_px": [0.5 * (bbox[0] + bbox[2]), bbox[3]],
        "court_m": [x, y],
        "conf": conf,
        "kps": None,
        "half": half,
        "in_court": 0.0 <= x <= 10.0 and ((10.0 <= y <= 20.2) if half == "near" else (-0.1 <= y <= 10.0)),
    }


class TestPlayerTrackingLogic(unittest.TestCase):
    def test_auto_visible_polygon_uses_tight_margin(self):
        # Identity-like scaling from 10x20m court into 1000x500 frame
        H = np.array([[80.0, 0.0, 100.0], [0.0, 20.0, 50.0], [0.0, 0.0, 1.0]], dtype=np.float64)
        poly = job_common.auto_visible_polygon(H, width=1000, obs_top_y=480)
        xs = [p[0] for p in poly]
        # With default 0.25m margin, x=0..10 maps to ~80..920 (not 52..948 from 0.6m)
        self.assertGreaterEqual(min(xs), 75)
        self.assertLessEqual(max(xs), 925)

    def test_apply_geometry_clamps_legacy_wide_margins(self):
        legacy_geom = {
            "far_crop": [213, 138, 648, 280],
            "far_width_px": 350.0,
            "net_y": 267.0,
            "scale_k": 1.0,
            "near_y0": 115,
            "near_min_feet_y": 259.5,  # old -0.0215 * fw
            "near_min_h": 55.0,
            "far_min_h": 34.0,
            "far_max_h": 112.0,
            "far_max_y2": 272.0,       # old +0.013 * fw
            "far_feet_floor_y": 221.5,
            "poly_margin_px": 24.0,    # old 24px
            "ball_mask_top_y": 75,
            "ball_y_floor": 222.0,
        }
        tracker.apply_geometry(legacy_geom, "cpu")
        self.assertLessEqual(tracker.POLY_MARGIN_PX, 10.0)
        self.assertGreaterEqual(tracker.NEAR_MIN_FEET_Y, 267.0 - 0.008 * 350.0 - 1e-6)
        self.assertLessEqual(tracker.FAR_MAX_Y2, 267.0 + 0.008 * 350.0 + 1e-6)
        self.assertEqual(tracker.NEAR_IMGSZ, 448)

    def test_near_imgsz_scales_with_resolution(self):
        # 1080p calibration (scale_k ~1.97): near players were lost when the 1920-wide ROI ran at 448
        geom_1080 = {
            "far_crop": [521, 151, 1379, 538], "far_width_px": 689.3, "net_y": 513.3, "scale_k": 1.9694,
            "near_y0": 106, "near_min_feet_y": 507.8, "near_min_h": 108.2, "far_min_h": 66.9,
            "far_max_h": 220.6, "far_max_y2": 518.8, "far_feet_floor_y": 316.0, "poly_margin_px": 19.7,
            "ball_mask_top_y": 148, "ball_y_floor": 316.0,
        }
        tracker.apply_geometry(geom_1080, "cpu")
        self.assertEqual(tracker.NEAR_IMGSZ, 896)

    def test_out_of_frame_does_not_snap_to_edge_bystander(self):
        stab = tracker.FourSlotStabilizer()
        # Lock both near players inside court over 2 frames
        p0 = _det(2.2, 16.0, "near", 0.85)
        p1 = _det(7.4, 16.5, "near", 0.85)
        stab.update([p0, p1])
        res = stab.update([p0, p1])
        self.assertIsNotNone(res[0])
        self.assertIsNotNone(res[1])

        # Now slot 1 steps out of frame and a bystander appears at the right calibration edge (x=10.15, y=10.5)
        bystander = _det(10.15, 10.5, "near", 0.72)
        for _ in range(8):
            res = stab.update([p0, bystander])
        # Slot 0 stays tracked; slot 1 must be None (out of frame), NOT snapped to bystander!
        self.assertIsNotNone(res[0])
        self.assertLess(abs(res[0]["court_m"][0] - 2.2), 0.3)
        self.assertIsNone(res[1])

    def test_missing_slot_does_not_teleport_on_single_stray_frame(self):
        stab = tracker.FourSlotStabilizer()
        p0 = _det(2.0, 15.0, "near", 0.85)
        p1 = _det(7.8, 17.5, "near", 0.85)
        stab.update([p0, p1])
        stab.update([p0, p1])

        # Slot 1 disappears for 5 frames
        for _ in range(5):
            stab.update([p0])

        # A single stray false positive appears far from slot 1's last position (7.8, 17.5) -> (3.5, 11.0)
        stray = _det(3.5, 11.0, "near", 0.65)
        res = stab.update([p0, stray])
        self.assertIsNone(res[1])

        # Real player re-enters near where they left (7.4, 18.2) -> within spatial gate -> re-acquired!
        back = _det(7.4, 18.2, "near", 0.80)
        res = stab.update([p0, back])
        self.assertIsNotNone(res[1])
        self.assertGreater(res[1]["court_m"][0], 7.0)

    def test_reacquire_after_long_gap_requires_two_core_frames(self):
        stab = tracker.FourSlotStabilizer()
        p0 = _det(2.0, 15.0, "near", 0.85)
        p1 = _det(7.8, 17.5, "near", 0.85)
        stab.update([p0, p1])
        stab.update([p0, p1])

        # Slot 1 out of frame for > MAX_DIRECT_MISS frames
        for _ in range(15):
            stab.update([p0])

        # Appears at a new position inside core court (6.2, 13.0): 1st frame stays pending, 2nd locks
        reenter = _det(6.2, 13.0, "near", 0.78)
        res1 = stab.update([p0, reenter])
        self.assertIsNone(res1[1])
        res2 = stab.update([p0, reenter])
        self.assertIsNotNone(res2[1])
        self.assertAlmostEqual(res2[1]["court_m"][0], 6.2, places=1)

    def test_px_to_court_raw_handles_negative_homography_scale(self):
        H_neg = -np.eye(3, dtype=np.float64)
        self.assertEqual(tracker.px_to_court_raw(H_neg, 5.0, 12.0), (5.0, 12.0))

    def test_dedup_cross_half_keeps_consistent_half(self):
        near_dup = _det(6.8, 9.8, "near", conf=0.44, bbox=[526, 159, 562, 260])
        far_real = _det(6.8, 8.9, "far", conf=0.82, bbox=[527, 159, 558, 259])
        kept = tracker._dedup_cross_half([near_dup, far_real])
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0]["half"], "far")


if __name__ == "__main__":
    unittest.main()
