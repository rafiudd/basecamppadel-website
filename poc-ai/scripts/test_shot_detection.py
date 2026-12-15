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


if __name__ == "__main__":
    unittest.main()
