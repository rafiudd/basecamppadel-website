#!/usr/bin/env python3
"""
Shot & rally detection from the TrackNetV3 ball track (30 fps, `<job>/ball_track.json`) plus the
3 fps player tracks (`tracks.json`). Replaces the old "ball near a player in a 3 fps record" rule.

What the camera (behind the NEAR baseline) lets us see, measured on two recordings:
  - TrackNet finds the ball well in the FAR half, but hardly ever in the near half: there it is
    big, fast and blurred (only 2-7% of detections are below the net line, none in the lower 3/8
    of the frame). So near-team hits are mostly not seen, they are INFERRED.

Rallies (ball in play): FLYING ball runs (moving at least a few px per frame, not a ball rolling
on the floor or held by a player) grouped while the gaps stay under RALLY_GAP_SEC. This follows
what players actually do; it does not depend on seeing every hit.

Hits:
  - Far team (B, slots 2/3): the ball turns (or vanishes and reappears turned) inside a far
    player's racket reach and then leaves TOWARDS the camera (moves down the image, or is lost and
    comes back from the near side, or rises well above the player = lob).
  - Near team (A, slots 0/1): the ball REAPPEARS from the near side flying away (a new ball run
    starting low in the far-court band, moving up the image) after it was last seen coming towards
    the camera; or, when the ball is visible, turns from coming to going in the near-court band.
    The hitter is the near player the reappearing path points back to.
  - Floor bounces, glass rebounds and balls bounced between points do neither.
  - Hits the camera could not see are INFERRED from the rules of the game: the ball must cross the
    net on every shot, so teams strictly alternate. Two hits of the same team in a row get one of
    the other team in between; long gaps get pairs at the typical shot interval. Inferred shots
    are marked `detected: "inferred"`.

Debug:  python poc-ai/scripts/shot_detection.py --job poc-ai/jobs/<id> [--sheet out.jpg [--team A|B]]
"""
from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from pathlib import Path
from typing import Callable

import numpy as np

from job_common import fmt_mmss
from point_outcome import evaluate_rally_point_outcome, infer_rally_server, smooth_americano_servers

# Speeds and sizes below in "px" are pixels of an 854-wide frame (the 480p the rules were tuned on);
# detect() rescales them to the real frame width, so a 1080p analysis uses the same rules.
REF_WIDTH_PX = 854.0
_px = 1.0  # real px per reference px for the running detect() call

# Ball runs (tracklets)
TRACK_MAX_GAP_FRAMES = 4          # frames without ball still inside one run
TRACK_MAX_JUMP_W = 0.10           # max ball jump per frame, share of image width
# Events inside / between runs
TURN_K = 3                        # frames before/after used for a direction change
TURN_MIN_DEG = 40.0
TURN_MIN_SPEED_PX = 1.2           # px/frame; below this the ball is (almost) still
GAP_EVENT_MAX_SEC = 0.8
# Near-team hit inferred from a ball run that reappears flying away
REENTRY_MIN_UP_PX = 1.0           # px/frame upwards at the start of the run
REENTRY_LOW_SHARE = 0.55          # run starts in the lower 55% of the far-court band (or below)
REENTRY_LEAD_SEC = 0.15           # the hit happened this long before the ball reappeared
GAP_TURN_MIN_DEG = 30.0           # across a short break the direction is less precise
FLOOR_BOUNCE_BELOW_FEET = 0.3     # near-band turn/reentry this many body heights below every near
                                  # player's feet is a floor bounce in front of them ...
FLOOR_BOUNCE_FOLLOW_SEC = 1.5     # ... when a near-team hit follows within this long (bounce, then hit)
# Rallies
FLY_MIN_EXTENT_W = 0.018          # a flying run spans at least this share of the image width ...
FLY_MIN_SPEED_PX = 1.5            # ... at this mean speed (px/frame); slower = rolling / held ball
RALLY_GAP_SEC = 3.5               # no flying ball for longer = point over
RALLY_MIN_SEC = 1.2
RALLY_MIN_FLY_RUNS = 2            # ... or one long flight of RALLY_MIN_FLY_FRAMES
RALLY_MIN_FLY_FRAMES = 30
RALLY_LEAD_SEC = 1.0              # a serve/hit can happen this long before the first flying run
# Shots
MIN_HIT_INTERVAL_SEC = 0.35       # two hits closer than this are one
SAME_TEAM_MERGE_SEC = 0.9         # the same team can't hit twice in a row this fast
SHOT_INTERVAL_SEC = 1.6           # typical time between two shots, used to place unseen hits
MIN_SHOTS_PER_RALLY = 2
# Classification
LOB_MIN_FLIGHT_SEC = 1.6
LOB_APEX_Y_SHARE = 0.15           # near-team lob: ball climbs into the top 15% of the frame ...
LOB_LOST_TOP_SHARE = 0.30         # ... or is lost going up in the top 30%
LOB_FAR_RISE = 2.0                # far-team lob: apex this many body heights above the hitter's head
# Dense pose around a hit (hit_pose.py) and how sure a technique has to be to be named
POSE_WIN_SEC = 0.3                # pose sampled this long before and after the hit ...
POSE_STEP_FRAMES = 2              # ... every other frame
FH_MIN_SIDE_BALL = 0.12           # ball this many body heights to one side of the torso = sure FH/BH
FH_MIN_SIDE_WRIST = 0.20          # same for the racket wrist when the contact itself was not seen
SPEED_MARGIN = 0.15               # a speed within 15% of a threshold does not decide between two overheads
# Label used instead of the technique when it is not sure (master teknik category -> label)
CATEGORY_LABEL = {"Di net": "Pukulan net", "Kaca / dinding": "Pukulan kaca"}
ALWAYS_NAMED = ("Servis", "Return servis")


# ---- helpers ----------------------------------------------------------------------------------
def _interp_players(records: list[dict], sec: float) -> list[dict | None]:
    """Player slots at `sec`, linearly interpolated between the 3 fps records."""
    lo, hi = 0, len(records) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if records[mid]["sec"] < sec:
            lo = mid + 1
        else:
            hi = mid
    after = records[lo]
    before = records[lo - 1] if lo > 0 else after
    span = after["sec"] - before["sec"]
    a = 0.0 if span <= 0 else min(1.0, max(0.0, (sec - before["sec"]) / span))
    out: list[dict | None] = []
    for s in range(4):
        p0, p1 = before["players"][s], after["players"][s]
        if p0 is None and p1 is None:
            out.append(None)
            continue
        if p0 is None or p1 is None:
            p = p0 or p1
            near_sec = before["sec"] if p0 else after["sec"]
            out.append({**p, "slot": s} if abs(near_sec - sec) <= 0.4 else None)
            continue
        out.append({
            "slot": s,
            "bbox": [p0["bbox"][i] + (p1["bbox"][i] - p0["bbox"][i]) * a for i in range(4)],
            "court_m": [p0["court_m"][i] + (p1["court_m"][i] - p0["court_m"][i]) * a for i in range(2)],
            "kps": p0["kps"] if a < 0.5 else p1["kps"],
        })
    return out


def _tracklets(ball: dict[int, tuple[float, float]], width: int) -> list[list[int]]:
    frames = sorted(ball)
    max_jump = TRACK_MAX_JUMP_W * width
    out: list[list[int]] = []
    cur: list[int] = []
    for f in frames:
        if cur:
            gap = f - cur[-1]
            px, py = ball[cur[-1]]
            x, y = ball[f]
            if gap > TRACK_MAX_GAP_FRAMES or math.hypot(x - px, y - py) > max_jump * gap:
                out.append(cur)
                cur = []
        cur.append(f)
    if cur:
        out.append(cur)
    return [t for t in out if len(t) >= 3]


def _vel(ball, frames: list[int], i: int, j: int) -> tuple[float, float]:
    """Ball velocity (reference px/frame, see REF_WIDTH_PX) between run indices i -> j."""
    (x0, y0), (x1, y1) = ball[frames[i]], ball[frames[j]]
    df = max(1, frames[j] - frames[i]) * _px
    return (x1 - x0) / df, (y1 - y0) / df


def _angle(v1, v2) -> float:
    n1, n2 = math.hypot(*v1), math.hypot(*v2)
    if n1 < 1e-6 or n2 < 1e-6:
        return 0.0
    c = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2)))
    return math.degrees(math.acos(c))


def _events(ball, tracklets: list[list[int]], fps: float) -> list[dict]:
    """Direction changes inside ball runs, and across short breaks between runs."""
    events: list[dict] = []
    for ti, fr in enumerate(tracklets):
        n = len(fr)
        cands = []
        for i in range(TURN_K, n - TURN_K):
            v1, v2 = _vel(ball, fr, i - TURN_K, i), _vel(ball, fr, i, i + TURN_K)
            s1, s2 = math.hypot(*v1), math.hypot(*v2)
            if max(s1, s2) < TURN_MIN_SPEED_PX:
                continue
            ang = _angle(v1, v2)
            ratio = max(s1, s2) / max(min(s1, s2), 0.3)
            if ang >= TURN_MIN_DEG or ratio >= 3.0:
                cands.append((fr[i], ang + min(ratio, 6.0) * 10.0, v1, v2))
        cands.sort(key=lambda c: -c[1])
        taken: list[int] = []
        for f, score, v1, v2 in cands:
            if all(abs(f - t) > 6 for t in taken):
                taken.append(f)
                events.append({"frame": f, "pos": ball[f], "score": score, "v_in": v1, "v_out": v2, "kind": "turn", "run": ti})
        if ti + 1 < len(tracklets):
            nxt = tracklets[ti + 1]
            if (nxt[0] - fr[-1]) / fps <= GAP_EVENT_MAX_SEC:
                v1 = _vel(ball, fr, max(0, n - 1 - TURN_K), n - 1)
                v2 = _vel(ball, nxt, 0, min(len(nxt) - 1, TURN_K))
                if _angle(v1, v2) >= GAP_TURN_MIN_DEG:
                    events.append({
                        "frame": fr[-1], "pos": ball[fr[-1]], "score": _angle(v1, v2), "v_in": v1, "v_out": v2,
                        "kind": "gap", "resume_frame": nxt[0], "resume_pos": ball[nxt[0]], "run": ti,
                    })
    events.sort(key=lambda e: e["frame"])
    return events


def _placeholder_player(slot: int) -> dict:
    """A player the camera did not see at that moment: middle of their half, on their side."""
    team_a = slot < 2
    return {"slot": slot, "bbox": [0, 0, 0, 0], "court_m": [2.5 if slot % 2 == 0 else 7.5, 17.0 if team_a else 3.0], "kps": None}


def _below_near_feet(players: list[dict | None], y: float) -> bool:
    """Ball well below the feet of every near player seen: it is on the floor between them and the
    camera (a bounce), not at a racket. False when no near player is seen."""
    near = [p for p in players[:2] if p is not None]
    if not near:
        return False
    for p in near:
        _x1, y1, _x2, y2 = p["bbox"]
        if y <= y2 + FLOOR_BOUNCE_BELOW_FEET * max(8.0 * _px, y2 - y1):
            return False
    return True


def _overhead_pose(p: dict | None, hgt: float) -> bool:
    """Wrist above the nose in the player's pose (COCO keypoints: 0 nose, 9/10 wrists)."""
    kps = (p or {}).get("kps")
    if not kps or len(kps) < 11:
        return False
    nose_y = kps[0][1]
    return nose_y > 1 and any(1 < kps[i][1] < nose_y - 0.05 * hgt for i in (9, 10))


def _torso(s: dict) -> tuple[float, float]:
    pts = [s["kps"][k] for k in (5, 6, 11, 12) if s["kps"][k]]
    if pts:
        return sum(q[0] for q in pts) / len(pts), sum(q[1] for q in pts) / len(pts)
    x1, y1, x2, y2 = s["bbox"]
    return (x1 + x2) / 2.0, (y1 + y2) / 2.0


def _pose_feats(samples: list[dict] | None, f_hit: int, facing: int) -> dict | None:
    """Contact pose from the dense samples around a hit: the sample where a wrist is furthest from
    the torso (the arm reaching for the ball). `facing` is +1 when the player's right is image-right
    (back to the camera), -1 when facing it. No left/right keypoint labels are used: on players seen
    from behind the model often swaps them.
      wrist_side: that wrist's side of the torso, in body heights, + = the player's right
      raised:     that wrist above the head at contact (overhead)"""
    if not samples:
        return None
    best = None
    for s in samples:
        x1, y1, x2, y2 = s["bbox"]
        h = max(8.0, y2 - y1)
        tx, ty = _torso(s)
        kps = s["kps"]
        nose = kps[0]
        shoulders = [kps[k][1] for k in (5, 6) if kps[k]]
        for k in (9, 10):
            w = kps[k]
            if not w:
                continue
            ext = math.hypot(w[0] - tx, w[1] - ty) / h
            if best is None or ext > best["ext"]:
                if nose:
                    raised = w[1] < nose[1] - 0.03 * h
                elif shoulders:
                    raised = w[1] < min(shoulders) - 0.2 * h
                else:
                    raised = False
                best = {"ext": ext, "side": (w[0] - tx) * facing / h, "raised": raised, "frame": s["frame"]}
    closest = min(samples, key=lambda s: abs(s["frame"] - f_hit))
    out = {"torso_x": _torso(closest)[0], "n": len(samples)}
    if best is not None:
        out.update(wrist_side=round(best["side"], 2), wrist_ext=round(best["ext"], 2), raised=best["raised"], contact_frame=best["frame"])
    return out


def _pose_frames(h: dict, fps: float) -> list[int]:
    """Frames to sample the hitter's pose in. A near-team hit seen only once the ball reappeared
    happened shortly before `seen`."""
    win = max(2, int(round(POSE_WIN_SEC * fps)))
    if h["kind"] == "reentry":
        lo, hi = h["seen"] - int(round(1.5 * win)), h["seen"]
    else:
        lo, hi = h["frame"] - win, h["frame"] + win
    return list(range(max(0, lo), hi + 1, POSE_STEP_FRAMES))


# ---- detection --------------------------------------------------------------------------------
def detect(
    ball_track: dict,
    records: list[dict],
    calib: dict,
    valid_names: set[str],
    player_names: list[str],
    categories: dict[str, str] | None = None,
    hit_pose: Callable[[list[dict]], list[list[dict]]] | None = None,
) -> tuple[list[dict], list[dict], dict]:
    """Returns (shots, rally_summaries, debug) in the shapes shot_and_match_analyzer expects.

    categories: master teknik name -> category; a shot whose technique is not sure is labelled with
      its category ("Overhead", "Groundstroke", ...) and keeps the best guess in `teknik_guess`.
    hit_pose: dense pose around the hits (hit_pose.sample_hit_poses with the video bound); without it
      the 3 fps track poses are used."""
    global _px
    fps = float(ball_track["fps"])
    width = int(ball_track["width"])
    _px = width / REF_WIDTH_PX
    ball = {int(f): (float(x), float(y)) for f, _s, x, y, *_ in ball_track["frames"]}
    geom = calib["geometry"]
    fw = float(geom["far_width_px"])
    H_c2i = np.array(calib["H_court_to_img"], dtype=np.float64)

    def proj(xm: float, ym: float) -> tuple[float, float]:
        v = H_c2i @ np.array([xm, ym, 1.0])
        return float(v[0] / v[2]), float(v[1] / v[2])

    def row_fn(ym: float):
        (lx, ly), (rx, ry) = proj(0.0, ym), proj(10.0, ym)
        return lambda x: ly + (ry - ly) * (x - lx) / max(1e-6, rx - lx)

    net_row, far_row = row_fn(10.0), row_fn(0.0)

    runs = _tracklets(ball, width)
    events = _events(ball, runs, fps)

    def run_vel(t: list[int], start: bool) -> tuple[float, float]:
        k = min(TURN_K + 1, len(t) - 1)
        return _vel(ball, t, 0, k) if start else _vel(ball, t, len(t) - 1 - k, len(t) - 1)

    # ---- near-team hits inferred from runs that reappear flying away -------------------------
    near_cands: list[dict] = []
    for i, t in enumerate(runs):
        x0, y0 = ball[t[0]]
        vx, vy = run_vel(t, start=True)
        band = max(4.0 * _px, net_row(x0) - far_row(x0))
        low = y0 >= net_row(x0) - REENTRY_LOW_SHARE * band
        prev = runs[i - 1] if i else None
        gap = (t[0] - prev[-1]) / fps if prev else 99.0
        came_towards = prev is None or gap >= 0.6 or run_vel(prev, start=False)[1] > 0.3
        if vy <= -REENTRY_MIN_UP_PX and gap >= 0.1 and came_towards and (low or vy <= -3.0):
            near_cands.append({
                "frame": max(0, t[0] - int(REENTRY_LEAD_SEC * fps)), "seen": t[0], "pos": (x0, y0), "dir": (vx, vy), "kind": "reentry",
                "floor": _below_near_feet(_interp_players(records, t[0] / fps), y0),
            })
    # ... and visible near-band turns from coming (down) to going (up)
    for e in events:
        x, y = e["pos"]
        band = max(4.0 * _px, net_row(x) - far_row(x))
        if e["v_in"][1] > 0.8 and e["v_out"][1] < -0.8 and y >= net_row(x) - 0.3 * band:
            near_cands.append({
                "frame": e["frame"], "seen": e["frame"], "pos": (x, y), "dir": e["v_out"], "kind": "near-turn",
                "floor": _below_near_feet(_interp_players(records, e["frame"] / fps), y),
            })
    # A turn low on the floor in front of the near players followed by another near-team hit is the
    # ball bouncing before that hit: counting it too would make the same team hit twice in a row and
    # invent a far-team hit between the two.
    near_cands = [
        c for c in near_cands
        if not c["floor"] or not any(
            not o["floor"] and 0 < o["seen"] - c["seen"] <= FLOOR_BOUNCE_FOLLOW_SEC * fps for o in near_cands
        )
    ]

    def near_hitter(c: dict) -> tuple[int | None, float, dict | None]:
        players = _interp_players(records, c["frame"] / fps)
        x0, y0 = c["pos"]
        dx, dy = c["dir"]
        best, best_d, best_p = None, 9.0, None
        for p in players[:2]:
            if p is None:
                continue
            x1, y1, x2, y2 = p["bbox"]
            h = max(8.0 * _px, y2 - y1)
            target_y = y1 + 0.45 * h  # racket height
            x_at = x0 + (target_y - y0) / dy * dx if abs(dy) > 0.3 else x0
            x_at = max(-width, min(2 * width, x_at))
            d = abs(x_at - (x1 + x2) / 2.0) / h
            if d < best_d:
                best, best_d, best_p = p["slot"], d, {**p, "x_at": x_at}
        if best is None:  # nobody seen near the camera: guess the side from the ball
            best, best_d = (0 if x0 < width / 2 else 1), 2.0
        return best, best_d, best_p

    near_frames = sorted(c["seen"] for c in near_cands)

    def reenters_after(f: int, within_sec: float) -> bool:
        return any(f < g <= f + within_sec * fps for g in near_frames)

    # ---- far-team hits: turn inside a far player's reach, then the ball leaves towards the camera
    far_hits: list[dict] = []
    bounces: list[dict] = []
    for e in events:
        players = _interp_players(records, e["frame"] / fps)
        positions = [e["pos"]] + ([e["resume_pos"]] if e.get("resume_pos") else [])
        best, best_d, best_p = None, 9.0, None
        for p in players[2:]:
            if p is None:
                continue
            x1, y1, x2, y2 = p["bbox"]
            h = max(8.0, y2 - y1)
            for bx, by in positions:
                if not (x1 - 0.6 * h <= bx <= x2 + 0.6 * h and y1 - 0.4 * h <= by <= y2 - 0.12 * h):
                    continue
                f = e["frame"]
                start = e.get("resume_frame", f + 1)
                post = [(g, ball[g]) for g in range(start, f + int(1.2 * fps)) if g in ball]
                towards = False
                if len(post) >= 3:
                    k = min(len(post) - 1, 6)
                    vy = (post[k][1][1] - post[0][1][1]) / max(1, post[k][0] - post[0][0])
                    towards = vy > 0.6
                rises = any(y < y1 - 0.5 * h for _g, (_x, y) in post)
                ok = towards or (rises and reenters_after(f, 3.5)) or (len(post) < 3 and reenters_after(f, 2.5))
                if not ok:
                    continue
                d = math.hypot((bx - (x1 + x2) / 2.0) / h, (by - (y1 + 0.35 * h)) / h)
                if d < best_d:
                    best, best_d, best_p = p["slot"], d, p
        if best is None:
            bounces.append(e)
        else:
            far_hits.append({**e, "slot": best, "dist": best_d, "player": best_p})

    hits_all: list[dict] = list(far_hits)
    for c in near_cands:
        slot, d, p = near_hitter(c)
        if p is None:
            p = {**_placeholder_player(slot), "x_at": c["pos"][0]}
        hits_all.append({**c, "slot": slot, "dist": d, "player": p})
    hits_all.sort(key=lambda h: h["frame"])

    # ---- unseen hits: who of a team most likely hit at `f` ----------------------------------------
    H_i2c = np.linalg.inv(H_c2i)
    img_h = int(ball_track.get("height") or 480)

    def court_x(x: float, y: float) -> float:
        yy = min(max(y, far_row(x)), float(img_h))  # ball is in the air: use the floor row below it
        v = H_i2c @ np.array([x, yy, 1.0])
        return float(v[0] / v[2])

    def inferred(team: str, f: int) -> dict:
        players = _interp_players(records, f / fps)
        slots = (0, 1) if team == "A" else (2, 3)
        obs = None
        for d in range(int(fps)):
            obs = ball.get(f + d) or ball.get(f - d)
            if obs:
                break
        cands = [players[sl] for sl in slots if players[sl] is not None]
        if not cands:
            sl = slots[0] if obs is None or obs[0] < width / 2 else slots[1]
            p = _placeholder_player(sl)
        elif obs is None or len(cands) == 1:
            p = cands[0] if len(cands) == 1 else cands[int(f / fps) % 2]
        else:
            bxm = court_x(*obs)
            p = min(cands, key=lambda c: abs(c["court_m"][0] - bxm))
        return {"frame": f, "seen": f, "pos": None, "kind": "inferred", "slot": p["slot"], "dist": 9.0,
                "player": {**p, "x_at": obs[0] if obs else None}}

    def team_of(h: dict) -> str:
        return "A" if h["slot"] < 2 else "B"

    def n_intervals(ratio: float, same_team: bool) -> int:
        """Shots between two hits must alternate teams: an even number of intervals between hits of
        the same team, odd between opposite teams; pick the one closest to the elapsed time."""
        options = range(2 if same_team else 1, 80, 2)
        return min(options, key=lambda n: abs(n - ratio))

    # ---- rallies: flying ball runs grouped by gaps ------------------------------------------------
    def flying(t: list[int]) -> bool:
        xs, ys = [ball[f][0] for f in t], [ball[f][1] for f in t]
        extent = math.hypot(max(xs) - min(xs), max(ys) - min(ys))
        path = sum(math.hypot(ball[t[i + 1]][0] - ball[t[i]][0], ball[t[i + 1]][1] - ball[t[i]][1]) for i in range(len(t) - 1))
        return extent >= FLY_MIN_EXTENT_W * width and path / max(1, t[-1] - t[0]) / _px >= FLY_MIN_SPEED_PX

    fly = [t for t in runs if flying(t)]
    groups: list[list[list[int]]] = []
    for t in fly:
        if groups and (t[0] - groups[-1][-1][-1]) / fps <= RALLY_GAP_SEC:
            groups[-1].append(t)
        else:
            groups.append([t])

    shots: list[dict] = []
    rallies: list[dict] = []
    plans: list[tuple[list[dict], int, list[dict]]] = []
    debug = {"runs": len(runs), "flying_runs": len(fly), "events": len(events), "far_hits": len(far_hits), "near_hits": len(near_cands), "groups": len(groups)}
    interval = SHOT_INTERVAL_SEC * fps

    for g in groups:
        ws, we = g[0][0], g[-1][-1]
        fly_frames = sum(len(t) for t in g)
        if fly_frames < RALLY_MIN_FLY_FRAMES and (len(g) < RALLY_MIN_FLY_RUNS or (we - ws) / fps < RALLY_MIN_SEC):
            continue
        f0, f1 = ws - int(RALLY_LEAD_SEC * fps), we
        cleaned: list[dict] = []
        for h in (h for h in hits_all if f0 <= h["frame"] <= f1 + int(0.3 * fps)):
            if cleaned:
                last = cleaned[-1]
                dt = (h["frame"] - last["frame"]) / fps
                if dt < MIN_HIT_INTERVAL_SEC or (team_of(h) == team_of(last) and dt < SAME_TEAM_MERGE_SEC):
                    if h["dist"] < last["dist"]:
                        cleaned[-1] = h
                    continue
            cleaned.append(h)

        # The first flight came from a hit we did not see (typically a near-team serve)
        if not cleaned or cleaned[0]["frame"] > ws + int(0.4 * fps):
            first_team = "A" if run_vel(g[0], start=True)[1] < 0 else "B"
            cleaned.insert(0, inferred(first_team, max(f0, ws - int(REENTRY_LEAD_SEC * fps))))
        # Teams alternate: fill hits the camera could not see
        seq = [cleaned[0]]
        for h in cleaned[1:]:
            prev = seq[-1]
            n = n_intervals((h["frame"] - prev["frame"]) / interval, team_of(h) == team_of(prev))
            team = team_of(prev)
            for k in range(1, n):
                team = "B" if team == "A" else "A"
                seq.append(inferred(team, prev["frame"] + int(round(k * (h["frame"] - prev["frame"]) / n))))
            seq.append(h)
        # ... and after the last seen hit: only infer 1 extra return if the ball kept flying for a
        # long stretch (>= 2.2 intervals) with multiple post-hit flying runs, never padding out-balls.
        post_runs = [t for t in g if t[0] > seq[-1]["frame"] + int(0.45 * fps)]
        if len(post_runs) >= 2 and (f1 - seq[-1]["frame"]) >= 1.85 * interval:
            seq.append(inferred("B" if team_of(seq[-1]) == "A" else "A", seq[-1]["frame"] + int(interval)))
        if len(seq) < MIN_SHOTS_PER_RALLY:
            continue
        plans.append((seq, f1, [b for b in bounces if f0 <= b["frame"] <= f1]))

    # Dense pose of the hitter around every hit the camera saw (inferred hits have no reliable time)
    if hit_pose is not None:
        posed = [
            h for seq, _f1, _b in plans for h in seq
            if h["kind"] != "inferred" and h["player"].get("bbox") and h["player"]["bbox"][3] > h["player"]["bbox"][1]
        ]
        samples = hit_pose([{"frames": _pose_frames(h, fps), "bbox": h["player"]["bbox"]} for h in posed])
        for h, smp in zip(posed, samples):
            h["poses"] = smp
        debug["posed_hits"] = len(posed)
        debug["posed_with_pose"] = sum(1 for smp in samples if smp)

    def court_xy(x: float, y: float) -> list[float]:
        yy = min(max(y, far_row(x)), float(img_h))
        v = H_i2c @ np.array([x, yy, 1.0])
        return [round(float(v[0] / v[2]), 2), round(float(v[1] / v[2]), 2)]

    raw_servers: list[tuple[str, str, float]] = []
    for seq, f1, rally_bounces in plans:
        rally_id = len(rallies) + 1
        rally_shots: list[dict] = []
        for k, h in enumerate(seq):
            nxt = seq[k + 1] if k + 1 < len(seq) else None
            prv = seq[k - 1] if k > 0 else None
            guess, sure, feats = _classify(h, prv, nxt, k, rally_bounces, ball, fps, fw, far_row, f1, valid_names, img_h)
            cat = (categories or {}).get(guess)
            teknik = guess if sure or not cat else CATEGORY_LABEL.get(cat, cat)
            slot = h["slot"]
            sec = h["frame"] / fps
            shot = {
                "id": f"shot-{len(shots) + 1:03d}",
                "rally_id": rally_id,
                "sec": round(sec, 2),
                "time": fmt_mmss(sec),
                "slot": slot,
                "player_name": player_names[slot],
                "team": team_of(h),
                "teknik": teknik,
                "teknik_guess": guess,
                "teknik_sure": sure,
                "statKey": None,  # filled by the analyzer (from teknik_guess)
                "ball_speed_mps": round(feats["speed_mps"], 2),
                "player_court_m": [round(v, 2) for v in h["player"]["court_m"]],
                "is_winner": False,
                "detected": h["kind"],
                "_feats": feats,
            }
            rally_shots.append(shot)
            shots.append(shot)

        last_s = rally_shots[-1]
        start = seq[0]["frame"]
        start_sec = round(start / fps, 2)
        end_sec = round(f1 / fps, 2)
        term_ball = court_xy(*ball[f1]) if (f1 in ball and end_sec > float(last_s["sec"]) + 0.22) else None
        outcome = evaluate_rally_point_outcome(rally_shots, records, end_sec, terminal_ball_m=term_ball)
        srv_team, srv_side, srv_conf = infer_rally_server(records, start_sec, rally_shots[0])
        raw_servers.append((srv_team, srv_side, srv_conf))

        rallies.append({
            "rally_id": rally_id,
            "start_sec": start_sec,
            "end_sec": end_sec,
            "duration_sec": round((f1 - start) / fps, 2),
            "shot_count": len(rally_shots),
            "winner_team": outcome["winner_team"],
            "outcome_type": outcome["outcome_type"],
            "decisive_slot": outcome["decisive_slot"],
            "decisive_team": outcome["decisive_team"],
            "outcome_reason": outcome["reason"],
            "server_team": srv_team,
            "serve_side": srv_side,
            "had_smash_a": "A" in outcome["smash_teams"],
            "had_smash_b": "B" in outcome["smash_teams"],
            "had_lob_a": "A" in outcome["lob_teams"],
            "had_lob_b": "B" in outcome["lob_teams"],
            "effective_lob_a": "A" in outcome["effective_lob_teams"],
            "effective_lob_b": "B" in outcome["effective_lob_teams"],
            "last_shot_teknik": last_s["teknik"],
            "last_shot_slot": last_s["slot"],
        })

    smoothed_servers = smooth_americano_servers(raw_servers)
    for r, st in zip(rallies, smoothed_servers):
        r["server_team"] = st

    debug["hits_in_rallies"] = len(shots)
    return shots, rallies, debug


def _classify(h, prv, nxt, idx, bounces, ball, fps, fw, far_row, rally_end, valid_names, img_h) -> tuple[str, bool, dict]:
    """(best-guess technique, sure?, features). Not sure = a closer call than the features can make
    (side of the body, speed near a threshold, hit time or hitter guessed): the caller shows the
    technique's category instead."""
    p = h["player"]
    slot = h["slot"]
    team_a = slot < 2
    xm, ym = p["court_m"]
    dist_net = abs(ym - 10.0)
    dist_back = (20.0 - ym) if team_a else ym
    near_side = xm <= 1.25 or xm >= 8.75
    x1, y1, x2, y2 = p["bbox"]
    hgt = max(8.0 * _px, y2 - y1)
    cx = (x1 + x2) / 2.0
    f_hit = h["frame"]
    facing = 1 if team_a else -1  # +1: back to the camera, the player's right is image-right
    pf = _pose_feats(h.get("poses"), f_hit, facing)
    body_x = pf["torso_x"] if pf else cx

    pos = h.get("pos")
    seen_x = p.get("x_at")
    if seen_x is None:
        seen_x = pos[0] if pos else cx
    rel_height = None
    fh_sure = False
    if not team_a and pos is not None:
        # far contact seen: which side of the body the ball was on, and how high
        bx, by = pos
        rel_height = (y2 - by) / hgt  # 0 = feet, 1 = top of the head
        side = (bx - body_x) * facing / hgt
        forehand = side > 0  # right-hander: forehand on the player's right
        fh_sure = abs(side) >= FH_MIN_SIDE_BALL
    elif pf and "wrist_side" in pf:
        # contact not seen: the arm reaching for the ball in the dense pose
        bx = seen_x
        forehand = pf["wrist_side"] > 0
        fh_sure = abs(pf["wrist_side"]) >= FH_MIN_SIDE_WRIST
    else:
        # near hit: where the reappearing ball path points back to; inferred: where the ball was around then
        bx = seen_x
        forehand = (bx - cx) * facing >= 0

    if pf and "raised" in pf:
        ball_high = rel_height is not None and rel_height >= 0.9
        overhead = pf["raised"] or ball_high
        # a high ball with no raised arm in the pose is often the ball passing over, not the contact
        overhead_sure = pf["raised"] or not ball_high
    else:
        overhead = (rel_height is not None and rel_height >= 0.9) or _overhead_pose(p, hgt)
        overhead_sure = rel_height is not None and rel_height >= 0.9

    f_end = nxt["frame"] if nxt else min(rally_end, f_hit + int(3 * fps))
    flight_sec = (f_end - f_hit) / fps
    flight = [(f, ball[f]) for f in range(h.get("seen", f_hit) + 1, f_end) if f in ball]
    apex_y = min((y for _f, (_x, y) in flight), default=None)
    if apex_y is None:
        rise = 0.0
    elif team_a:  # ball flies away: how far above the far baseline did it go
        rise = (far_row(bx) - apex_y) / fw
    else:  # ball comes towards the camera: how far above the hitter's head
        rise = (y1 - apex_y) / hgt if y2 > y1 else 0.0
    # near-team lob: climbs into the top of the frame, or is lost there still going up
    lost_up = (
        len(flight) >= 2
        and flight[-1][1][1] < LOB_LOST_TOP_SHARE * img_h
        and flight[-1][1][1] < flight[-2][1][1]
        and (f_end - flight[-1][0]) / fps >= 0.6
    )
    if team_a:
        high = (apex_y is not None and apex_y <= LOB_APEX_Y_SHARE * img_h) or lost_up
    else:
        high = rise >= LOB_FAR_RISE

    f_prev = prv["frame"] if prv else f_hit - int(2 * fps)
    bounces_before = sum(1 for b in bounces if f_prev < b["frame"] < f_hit - 2)
    since_prev = (f_hit - f_prev) / fps if prv else None

    # Shot speed = hitter -> next hitter over the flight time. Only measured when both hits were
    # seen; with a guessed hit time it is a placeholder that may not decide between techniques.
    if nxt is not None and flight_sec > 0.15:
        nx, ny = nxt["player"]["court_m"]
        speed = math.hypot(nx - xm, ny - ym) / flight_sec
    else:
        speed = 8.0
    speed_known = nxt is not None and flight_sec > 0.15 and h["kind"] != "inferred" and nxt["kind"] != "inferred"

    def clearly(above: float | None = None, below: float | None = None) -> bool:
        """The measured speed is clearly above / below these thresholds."""
        if not speed_known:
            return False
        if above is not None and speed < above * (1 + SPEED_MARGIN):
            return False
        return below is None or speed <= below * (1 - SPEED_MARGIN)

    lob = (not overhead) and (flight_sec >= LOB_MIN_FLIGHT_SEC or nxt is None) and high
    # Volley: at the net and no time / no seen bounce before the hit
    volley = dist_net <= 3.5 and prv is not None and (
        (team_a and since_prev is not None and since_prev <= 1.1) or (not team_a and bounces_before == 0 and since_prev is not None and since_prev <= 1.6)
    )
    off_glass = dist_back <= 2.0 and since_prev is not None and since_prev >= 1.8 and (team_a or bounces_before >= 2)

    feats = {
        "rel_height": None if rel_height is None else round(rel_height, 2), "overhead": overhead, "forehand": forehand,
        "fh_sure": fh_sure, "overhead_sure": overhead_sure, "speed_known": speed_known,
        "dist_net": round(dist_net, 1), "dist_back": round(dist_back, 1), "flight_sec": round(flight_sec, 2),
        "rise": round(rise, 2), "bounces_before": bounces_before, "since_prev": None if since_prev is None else round(since_prev, 2),
        "speed_mps": speed, "kind": h["kind"], "pose": pf,
    }

    def pick(*names: str) -> str:
        for n in names:
            if n in valid_names:
                return n
        return names[-1]

    def result(name: str, sure: bool) -> tuple[str, bool, dict]:
        name = pick(name)
        # a hit placed by the alternation rule has a guessed time and hitter: only its place in the rally is known
        return name, (sure and h["kind"] != "inferred") or name in ALWAYS_NAMED, feats

    if idx == 0 and dist_net >= 6.0 and not overhead and (rel_height is None or rel_height <= 0.75):
        return result("Servis", True)
    if idx == 1 and prv is not None and (prv["slot"] < 2) != team_a and dist_net >= 5.0 and not overhead:
        return result("Return servis", True)
    if overhead:
        if dist_back <= 2.5 and off_glass:
            return result("Bajada", overhead_sure)
        if dist_net <= 4.5 and speed >= 12.0:
            return result("Smash datar", overhead_sure and clearly(above=12.0))
        if speed >= 10.0:
            return result("Víbora", overhead_sure and clearly(above=10.0, below=None if dist_net > 4.5 else 12.0))
        return result("Bandeja", overhead_sure and clearly(below=10.0))
    if lob:
        return result("Lob", True)
    if volley:
        if speed <= 4.5:
            return result("Dejada (drop volley)", clearly(below=4.5))
        return result("Volley FH" if forehand else "Volley BH", fh_sure)
    if off_glass:
        if near_side:
            return result("Double glass", True)
        return result("Backwall FH" if forehand else "Backwall BH", fh_sure)
    if dist_net >= 6.0 and speed <= 5.0 and nxt is not None and abs(nxt["player"]["court_m"][1] - 10.0) <= 4.0:
        return result("Chiquita", clearly(below=5.0))
    return result("Forehand" if forehand else "Backhand", fh_sure)


# ---- debug CLI -------------------------------------------------------------------------------
if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--job", required=True)
    ap.add_argument("--sheet", help="write a contact sheet of sampled hits")
    ap.add_argument("--team", help="only sample this team (A/B) in the sheet")
    ap.add_argument("--teknik", help="only sample this technique in the sheet")
    ap.add_argument("--n", type=int, default=24)
    ap.add_argument("--seed", type=int, default=3)
    ap.add_argument("--pose", action="store_true", help="dense pose around the hits (needs the video and the pose model)")
    a = ap.parse_args()
    job = Path(a.job)
    ball_track = json.loads((job / "ball_track.json").read_text())
    records = json.loads((job / "tracks.json").read_text())["records"]
    calib = json.loads((job / "calibration.json").read_text())
    master = json.loads(Path("poc-ai/configs/master_teknik_prod.json").read_text(encoding="utf-8"))
    valid = {s["name"] for s in master["skills"] if s["type"] == "teknik"}
    cats = {s["name"]: s["category"] for s in master["skills"] if s["type"] == "teknik"}
    pose_fn = None
    if a.pose:
        from hit_pose import sample_hit_poses
        from job_common import ensure_pose_model, pick_device

        dev, model = pick_device(), ensure_pose_model()
        pose_fn = lambda rq: sample_hit_poses(job / "raw" / "match.mp4", rq, dev, model)  # noqa: E731
    shots, rallies, dbg = detect(ball_track, records, calib, valid, ["A1", "A2", "B1", "B2"], cats, pose_fn)
    print(dbg)
    print(f"{len(shots)} pukulan, {len(rallies)} rally, rata-rata {len(shots) / max(1, len(rallies)):.1f} pukulan/rally")
    print("pukulan per rally:", [r["shot_count"] for r in rallies])
    print("rally (detik):", [f"{r['start_sec']:.0f}-{r['end_sec']:.0f}" for r in rallies])
    print("tim:", Counter(s["team"] for s in shots), "cara:", Counter(s["detected"] for s in shots))
    print("label:", Counter(s["teknik"] for s in shots).most_common())
    print("tebakan:", Counter(s["teknik_guess"] for s in shots).most_common())
    print("yakin:", sum(1 for s in shots if s["teknik_sure"]), "dari", len(shots))

    if a.sheet:
        import random

        import cv2

        pool = [s for s in shots if (not a.teknik or s["teknik"] == a.teknik) and (not a.team or s["team"] == a.team)]
        random.Random(a.seed).shuffle(pool)
        pool = sorted(pool[: a.n], key=lambda s: s["sec"])
        cap = cv2.VideoCapture(str(job / "raw" / "match.mp4"))
        fps = cap.get(cv2.CAP_PROP_FPS)
        bmap = {int(r[0]): (r[2], r[3]) for r in ball_track["frames"]}
        tiles = []
        for s in pool:
            f = int(round(s["sec"] * fps))
            cap.set(cv2.CAP_PROP_POS_FRAMES, f)
            ok, fr = cap.read()
            if not ok:
                continue
            p = _interp_players(records, s["sec"])[s["slot"]]
            if p:
                x1, y1, x2, y2 = map(int, p["bbox"])
                cv2.rectangle(fr, (x1, y1), (x2, y2), (0, 255, 0), 2)
            for g in range(f - 20, f + 21):
                if g in bmap:
                    col = (255, 160, 0) if g < f else ((0, 255, 255) if g == f else (0, 0, 255))
                    cv2.circle(fr, (int(bmap[g][0]), int(bmap[g][1])), 4 if g == f else 3, col, -1)
            tile = cv2.resize(fr, (480, int(480 * fr.shape[0] / fr.shape[1])))
            ft = s["_feats"]
            label = f"{s['time']} {s['player_name']} {s['teknik'][:13]} [{s['detected']}] fl{ft['flight_sec']} r{ft['rise']}"
            cv2.rectangle(tile, (0, 0), (480, 16), (0, 0, 0), -1)
            cv2.putText(tile, label, (3, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1)
            tiles.append(tile)
        while len(tiles) % 4:
            tiles.append(np.zeros_like(tiles[0]))
        rows = [cv2.hconcat(tiles[i : i + 4]) for i in range(0, len(tiles), 4)]
        cv2.imwrite(a.sheet, cv2.vconcat(rows))
