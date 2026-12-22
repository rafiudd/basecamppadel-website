import unittest

import shot_detection as sd


def _player(slot, bbox):
    return {"slot": slot, "bbox": bbox, "court_m": [0.0, 0.0], "kps": None}


class BelowNearFeetTest(unittest.TestCase):
    def setUp(self):
        sd._px = 1920 / sd.REF_WIDTH_PX
        # Fernandez/Calvo job at 13.2 s: both near players seen, far players irrelevant
        self.players = [
            _player(0, [754, 461, 860, 639]),
            _player(1, [1065, 523, 1138, 693]),
            _player(2, [698, 264, 751, 393]),
            None,
        ]

    def test_floor_bounce_in_front_of_the_near_players(self):
        # the ball turned up at y=902, ~1.2 body heights below A2's feet
        self.assertTrue(sd._below_near_feet(self.players, 902))

    def test_ball_at_racket_height_is_not_a_bounce(self):
        self.assertFalse(sd._below_near_feet(self.players, 600))
        # just below the lower feet, inside the margin: a low hit, not a bounce
        self.assertFalse(sd._below_near_feet(self.players, 693 + 0.2 * (693 - 523)))

    def test_no_near_player_seen_is_never_a_bounce(self):
        self.assertFalse(sd._below_near_feet([None, None, self.players[2], None], 1000))


def _sample(frame, bbox, wrists, nose=None, torso_x=None):
    """A pose sample with shoulders and hips on `torso_x` (default: box centre)."""
    x1, y1, x2, y2 = bbox
    tx = (x1 + x2) / 2.0 if torso_x is None else torso_x
    h = y2 - y1
    kps = [None] * 17
    kps[0] = nose
    kps[5], kps[6] = [tx - 5, y1 + 0.25 * h], [tx + 5, y1 + 0.25 * h]
    kps[11], kps[12] = [tx - 4, y1 + 0.55 * h], [tx + 4, y1 + 0.55 * h]
    kps[9], kps[10] = wrists
    return {"frame": frame, "bbox": bbox, "kps": kps}


class PoseFeatsTest(unittest.TestCase):
    BOX = [100, 100, 160, 300]  # 200 px tall, torso at x=130

    def test_reaching_wrist_side_is_mirrored_for_a_player_facing_the_camera(self):
        # one wrist at the hip, the other reaching 80 px to image-right at chest height
        s = _sample(10, self.BOX, ([125, 210], [210, 160]), nose=[130, 120])
        back = sd._pose_feats([s], 10, facing=1)
        front = sd._pose_feats([s], 10, facing=-1)
        self.assertGreater(back["wrist_side"], sd.FH_MIN_SIDE_WRIST)  # near team: player's right
        self.assertLess(front["wrist_side"], -sd.FH_MIN_SIDE_WRIST)  # far team: player's left
        self.assertFalse(back["raised"])

    def test_contact_is_the_most_extended_sample(self):
        ready = _sample(8, self.BOX, ([115, 200], [145, 200]), nose=[130, 120])
        swing = _sample(10, self.BOX, ([60, 170], [140, 210]), nose=[130, 120])
        pf = sd._pose_feats([ready, swing], 9, facing=1)
        self.assertEqual(pf["contact_frame"], 10)
        self.assertLess(pf["wrist_side"], 0)

    def test_overhead_wrist_above_the_head(self):
        s = _sample(10, [100, 60, 160, 300], ([150, 70], [120, 200]), nose=[130, 110])
        self.assertTrue(sd._pose_feats([s], 10, facing=-1)["raised"])

    def test_no_samples(self):
        self.assertIsNone(sd._pose_feats([], 10, facing=1))


class PointOutcomeEngineTest(unittest.TestCase):
    def test_net_error_awards_point_to_opponent_as_unforced_error(self):
        import point_outcome as po

        shots = [
            {"team": "A", "slot": 0, "sec": 10.0, "teknik": "Servis", "ball_speed_mps": 8.0, "player_court_m": [7.2, 17.0]},
            {"team": "B", "slot": 2, "sec": 11.4, "teknik": "Return servis", "ball_speed_mps": 8.2, "player_court_m": [2.8, 3.0]},
            {"team": "A", "slot": 1, "sec": 12.7, "teknik": "Smash datar", "ball_speed_mps": 13.5, "player_court_m": [6.5, 13.2]},
        ]
        # Ball stopped right at the net on Team A's own side (y = 10.4 m) -> smash hit the net!
        recs = [{"sec": 13.0, "ball_m": [6.1, 10.4], "players": [None, None, {"court_m": [2.8, 3.5]}, {"court_m": [7.5, 3.8]}]}]
        out = po.evaluate_rally_point_outcome(shots, recs, rally_end_sec=13.2, terminal_ball_m=[6.1, 10.4])
        self.assertEqual(out["winner_team"], "B")
        self.assertEqual(out["outcome_type"], "unforced_error")
        self.assertEqual(out["decisive_slot"], 1)
        self.assertFalse(shots[-1]["is_winner"])

    def test_clean_smash_away_from_opponents_is_winner(self):
        import point_outcome as po

        shots = [
            {"team": "A", "slot": 0, "sec": 10.0, "teknik": "Servis", "ball_speed_mps": 8.0, "player_court_m": [7.2, 17.0]},
            {"team": "B", "slot": 2, "sec": 11.5, "teknik": "Lob", "ball_speed_mps": 6.5, "player_court_m": [2.5, 2.5]},
            {"team": "A", "slot": 0, "sec": 13.4, "teknik": "Smash datar", "ball_speed_mps": 14.0, "player_court_m": [3.2, 13.0]},
        ]
        # Ball landed deep in open court far from B1/B2
        recs = [{"sec": 13.9, "ball_m": [9.2, 2.0], "players": [None, None, {"court_m": [2.2, 3.2]}, {"court_m": [6.1, 3.8]}]}]
        out = po.evaluate_rally_point_outcome(shots, recs, rally_end_sec=14.1, terminal_ball_m=[9.2, 2.0])
        self.assertEqual(out["winner_team"], "A")
        self.assertEqual(out["outcome_type"], "winner")
        self.assertEqual(out["decisive_slot"], 0)
        self.assertTrue(shots[-1]["is_winner"])
        self.assertIn("A", out["smash_teams"])

    def test_americano_4point_service_smoothing_and_kde_heatmap(self):
        import point_outcome as po

        # 8 points where point #2 had a low-confidence noisy flip to B
        raw = [
            ("A", "kanan", 0.8),
            ("B", "kiri", 0.2),
            ("A", "kanan", 0.7),
            ("A", "kiri", 0.75),
            ("B", "kanan", 0.8),
            ("B", "kiri", 0.7),
            ("B", "kanan", 0.6),
            ("B", "kiri", 0.85),
        ]
        smoothed = po.smooth_americano_servers(raw)
        self.assertEqual(smoothed, ["A", "A", "A", "A", "B", "B", "B", "B"])

        grid, spots = po.build_player_kde_heatmap([[2.5, 13.0], [2.6, 13.2], [2.4, 17.8]], slot=0)
        self.assertEqual(len(grid), 48)
        self.assertEqual(len(grid[0]), 24)
        self.assertGreater(len(spots), 0)
        self.assertEqual(max(max(r) for r in grid), 100)


if __name__ == "__main__":
    unittest.main()
