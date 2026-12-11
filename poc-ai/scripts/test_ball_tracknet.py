import unittest

import ball_tracknet


def _rows(points):
    return [[f, f / 30.0, x, y, 0.7] for f, x, y in points]


class CleanTrackTest(unittest.TestCase):
    def test_drops_object_that_takes_turns_with_the_ball(self):
        # Barcelona job, frames 498-515: the ball flies right-to-left while the largest blob flips to
        # an object resting by the net (825, 392) for frames 504-506 and 508.
        ball = [(498, 1534, 759), (499, 1524, 763), (500, 1519, 769), (501, 1506, 782), (502, 1494, 793),
                (503, 1487, 799), (507, 1326, 684), (509, 1247, 617), (510, 1202, 579), (511, 1157, 549),
                (512, 1136, 534), (513, 1095, 506), (514, 1059, 484), (515, 1044, 474)]
        intruder = [(504, 825, 392), (505, 825, 392), (506, 825, 394), (508, 827, 398)]
        kept = ball_tracknet.clean_track(_rows(sorted(ball + intruder)), max_jump_px=0.12 * 1920)
        self.assertEqual(sorted(kept), [f for f, _, _ in ball])

    def test_keeps_separate_tracks_and_drops_strays(self):
        first = [(f, 400 + 20 * f, 300) for f in range(10)]
        stray = [(30, 1500, 200)]
        second = [(f, 900, 500 - 15 * (f - 60)) for f in range(60, 70)]
        kept = ball_tracknet.clean_track(_rows(first + stray + second), max_jump_px=0.12 * 1920)
        self.assertEqual(sorted(kept), [f for f, _, _ in first + second])


    def test_ball_leaving_the_top_does_not_reappear_mid_frame(self):
        # Barcelona job frames 602-608: a lob leaves at y=15, TrackNet then picks a reflection at y=694
        lob = [(f, 1268, 120 - 15 * (f - 595)) for f in range(595, 603)]
        reflection = [(f, 1251, 694 + 2 * (f - 608)) for f in range(608, 612)]
        kept = ball_tracknet.clean_track(_rows(lob + reflection), max_jump_px=0.12 * 1920, frame_h=1080)
        self.assertTrue(all(f in kept for f, _, _ in lob))
        self.assertFalse(ball_tracknet.linkable((1268, 15), (1251, 694), 6, 0.12 * 1920, 1080))
        self.assertTrue(ball_tracknet.linkable((1268, 15), (1290, 60), 3, 0.12 * 1920, 1080))

    def test_drops_short_chain_beside_the_court_keeps_ball_off_the_side_glass(self):
        poly = [[588, 311], [1308, 313], [1698, 932], [203, 927]]
        reflection = [(f, 1690, 600 + 4 * (f - 100)) for f in range(100, 106)]
        # a ball that comes off the side glass beside the court and back into play stays
        off_glass = [(f, 1500 + 25 * (f - 200), 650) for f in range(200, 206)] + [
            (f, 1625 - 25 * (f - 206), 650) for f in range(206, 214)
        ]
        kept = ball_tracknet.clean_track(
            _rows(reflection + off_glass), max_jump_px=0.12 * 1920, frame_h=1080, court_poly=poly, side_margin_px=103
        )
        self.assertFalse(any(f in kept for f, _, _ in reflection))
        self.assertTrue(all(f in kept for f, _, _ in off_glass))


if __name__ == "__main__":
    unittest.main()
