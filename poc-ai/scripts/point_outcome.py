#!/usr/bin/env python3
"""
100% Local Point Outcome Engine, Americano Service Rotation, Scoreboard Stagnation Guard,
and 2D Gaussian KDE Court Heatmap Generator for Basecamp AI.

Designed for Stage 1:
  - 1 video = 1 complete Match / Round without side-switching (Team A = near court, Team B = far court).
  - Americano / Rally-Point scoring when video gameplay is used (`1 rally = 1 point`),
    while honouring admin `officialScore` first and active (non-0-0) OBS video overlays second.
"""
from __future__ import annotations

import math
from typing import Sequence

import cv2
import numpy as np

ATTACKING_OVERHEADS = {"Smash datar", "Smash x3 / x4", "Víbora", "Bandeja", "Bajada", "Rulo", "Gancho"}
NET_ATTACK_SHOTS = {"Volley FH", "Volley BH", "Dejada (drop volley)", "Block", "Passing shot"}


def opponent_team(team: str) -> str:
    return "B" if team == "A" else "A"


def detect_overlay_scoreboard_activity(video_path: str | None, obs_top_y: int | None = None) -> dict:
    """
    Checks whether the video has an active OBS scoreboard bar whose score digits actually change,
    or if there is no overlay / the overlay stays stuck at 0-0 throughout the match.
    """
    if not video_path:
        return {"detected": False, "active": False, "reason": "no_video"}

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return {"detected": False, "active": False, "reason": "unreadable_video"}

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if width < 320 or height < 240 or total_frames < 60:
        cap.release()
        return {"detected": False, "active": False, "reason": "short_or_small_video"}

    bar_top = obs_top_y if (obs_top_y is not None and 0 < obs_top_y < height - 24) else int(round(height * 0.825))
    if height - bar_top < 24:
        cap.release()
        return {"detected": False, "active": False, "reason": "no_overlay_bar"}

    # Sample 7 evenly spaced frames across [8%..92%] of the matchclip
    sample_fracs = [0.08, 0.22, 0.36, 0.50, 0.64, 0.78, 0.92]
    score_crops: list[np.ndarray] = []
    bar_crops: list[np.ndarray] = []

    # Basecamp OBS scoreboard (`OverlayScoreboard.tsx`) places team set & game boxes in x=[69%..83%] of the bottom bar
    sx0, sx1 = int(round(width * 0.69)), int(round(width * 0.83))
    sy0, sy1 = bar_top + int(round((height - bar_top) * 0.12)), height - int(round((height - bar_top) * 0.10))

    for frac in sample_fracs:
        f_idx = min(total_frames - 1, max(0, int(round(total_frames * frac))))
        cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        gray_bar = cv2.cvtColor(frame[bar_top:height, :], cv2.COLOR_BGR2GRAY)
        gray_score = cv2.cvtColor(frame[sy0:sy1, sx0:sx1], cv2.COLOR_BGR2GRAY)
        bar_crops.append(gray_bar)
        score_crops.append(gray_score)

    cap.release()
    if len(score_crops) < 3:
        return {"detected": False, "active": False, "reason": "insufficient_samples"}

    # Check if the bottom region is a static graphic bar (low frame-to-frame motion on the left branding area)
    brand_w = max(20, int(round(width * 0.14)))
    brand_diffs = [
        float(np.mean(cv2.absdiff(bar_crops[i][:, :brand_w], bar_crops[0][:, :brand_w])))
        for i in range(1, len(bar_crops))
    ]
    has_static_overlay = float(np.median(brand_diffs)) < 12.0
    if not has_static_overlay:
        return {"detected": False, "active": False, "reason": "no_static_overlay"}

    # Measure whether the score digit boxes ever changed from the start of the match to the end
    score_diffs = [
        float(np.mean(cv2.absdiff(score_crops[i], score_crops[0])))
        for i in range(1, len(score_crops))
    ]
    max_score_diff = max(score_diffs) if score_diffs else 0.0
    # When digits change (e.g. 0 -> 1 -> 2 -> 4), mean absdiff on the crisp score boxes exceeds ~3.5;
    # when stuck at 0-0 the entire video, compression noise keeps mean absdiff < 1.5.
    if max_score_diff < 3.5:
        return {
            "detected": True,
            "active": False,
            "reason": "stagnant_0_0",
            "maxScoreBoxDiff": round(max_score_diff, 3),
        }

    return {
        "detected": True,
        "active": True,
        "reason": "score_boxes_changed",
        "maxScoreBoxDiff": round(max_score_diff, 3),
    }


def _nearest_record(records: Sequence[dict], sec: float) -> dict | None:
    if not records:
        return None
    lo, hi = 0, len(records) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if records[mid]["sec"] < sec:
            lo = mid + 1
        else:
            hi = mid
    cand = records[lo]
    if lo > 0 and abs(records[lo - 1]["sec"] - sec) < abs(cand["sec"] - sec):
        cand = records[lo - 1]
    return cand


def infer_rally_server(
    records: Sequence[dict],
    rally_start_sec: float,
    first_shot: dict | None,
) -> tuple[str, str, float]:
    """
    Infers `(server_team, serve_side, confidence)` for a rally using Padel's universal serve geometry:
      - On every Padel serve, the SERVING team already has 1 partner stationed near the net
        (`dist_net < 5.2 m`) and 1 server behind the service line (`dist_net >= 5.5 m`).
      - The RECEIVING team must keep BOTH players behind their service line (`dist_net >= 5.0 m`)
        because volleying a serve is illegal in Padel.
    """
    window = [r for r in records if rally_start_sec - 1.2 <= r["sec"] <= rally_start_sec + 0.8]
    if not window:
        rec = _nearest_record(records, rally_start_sec)
        window = [rec] if rec else []

    score_a = 0.0
    score_b = 0.0
    side_x_a: list[float] = []
    side_x_b: list[float] = []

    for r in window:
        players = r.get("players") or [None, None, None, None]
        pa = [p for p in players[:2] if p is not None]
        pb = [p for p in players[2:] if p is not None]

        # Net-partner + baseline-server signature
        a_dnet = [abs(p["court_m"][1] - 10.0) for p in pa]
        b_dnet = [abs(p["court_m"][1] - 10.0) for p in pb]

        if any(d <= 5.1 for d in a_dnet) and any(d >= 5.3 for d in a_dnet):
            score_a += 1.6
        elif a_dnet and all(d >= 5.3 for d in a_dnet):
            score_b += 0.8

        if any(d <= 5.1 for d in b_dnet) and any(d >= 5.3 for d in b_dnet):
            score_b += 1.6
        elif b_dnet and all(d >= 5.3 for d in b_dnet):
            score_a += 0.8

        # Track the deeper player's x coordinate to identify right (deuce) vs left (ad) service box
        if pa:
            deep_a = max(pa, key=lambda p: abs(p["court_m"][1] - 10.0))
            side_x_a.append(float(deep_a["court_m"][0]))
        if pb:
            deep_b = max(pb, key=lambda p: abs(p["court_m"][1] - 10.0))
            side_x_b.append(float(deep_b["court_m"][0]))

    if first_shot is not None:
        weight = 1.8 if first_shot.get("teknik") == "Servis" else 1.1
        if first_shot["team"] == "A":
            score_a += weight
        else:
            score_b += weight

    total = max(0.1, score_a + score_b)
    team = "A" if score_a >= score_b else "B"
    conf = round(abs(score_a - score_b) / total, 2)

    if team == "A":
        med_x = float(np.median(side_x_a)) if side_x_a else 7.0
        # Team A faces away from camera: x > 5m is right side (deuce), x < 5m is left side (ad)
        serve_side = "kanan" if med_x >= 5.0 else "kiri"
    else:
        med_x = float(np.median(side_x_b)) if side_x_b else 3.0
        # Team B faces camera: x < 5m (image left) is their right side (deuce)
        serve_side = "kanan" if med_x <= 5.0 else "kiri"

    return team, serve_side, conf


def smooth_americano_servers(raw_servers: list[tuple[str, str, float]]) -> list[str]:
    """
    Applies a soft Americano 4-point service-rotation prior over `(team, side, confidence)`.
    In Americano, service switches teams every 4 points (allowing an initial offset 0..3 in case the
    clip started mid-rotation). High-confidence visual serve detections override the prior when a
    non-standard rotation occurs, while low-confidence rallies snap cleanly to the 4-point cadence.
    """
    n = len(raw_servers)
    if n == 0:
        return []

    best_seq: list[str] = [t for t, _s, _c in raw_servers]
    best_cost = float("inf")

    for start_team in ("A", "B"):
        for offset in range(4):
            seq = []
            cost = 0.0
            for i, (obs_team, _side, conf) in enumerate(raw_servers):
                block = (i + offset) // 4
                exp_team = start_team if (block % 2 == 0) else opponent_team(start_team)
                seq.append(exp_team)
                if exp_team != obs_team:
                    cost += 0.35 + conf
            if cost < best_cost:
                best_cost = cost
                best_seq = seq

    # Keep visual observation whenever visual confidence is very strong (>= 0.68), else use smoothed cadence
    final_servers: list[str] = []
    for i, (obs_team, _side, conf) in enumerate(raw_servers):
        final_servers.append(obs_team if conf >= 0.68 else best_seq[i])
    return final_servers


def evaluate_rally_point_outcome(
    rally_shots: list[dict],
    records: Sequence[dict],
    rally_end_sec: float,
    terminal_ball_m: list[float] | None = None,
) -> dict:
    """
    Determines the point winner (`winner_team`: 'A' | 'B'), how the point ended
    (`outcome_type`: 'winner' | 'unforced_error'), the decisive player slot (`decisive_slot`),
    and tactical point conversion flags (`had_smash`, `smash_teams`, `had_lob`, `lob_teams`).

    100% local geometric physics on the final shot + post-shot ball & opponent positions:
      1. Net / Short Error: ball dies on the hitter's own half or inside the net band (|y - 10| <= 1.25 m)
         without crossing deep into opponent court -> Unforced Error by hitter (point to opponent).
      2. Out / Boundary Error: ball exits court bounds (x < -0.35 or x > 10.35 or y < -0.45 or y > 20.45)
         directly without an opponent touch -> Unforced Error by hitter (point to opponent).
      3. Clean Attacking / Placement Winner: attacking shot (overhead/smash/volley/passing or fast ball)
         lands inside valid opponent court out of reach of both opponents (nearest opponent >= 2.25 m),
         or hitter dominates net while pinning opponents deep -> Winner by hitter.
      4. Reachable Neutral Ball Missed by Receiver: when `last_shot` is a controlled neutral/defensive ball
         (e.g. Lob, Forehand, Backhand, Chiquita, Servis) that crosses cleanly into opponent court right to
         an opponent player (`nearest_opp < 2.25 m`) and never comes back (typical near-court missed return),
         the receiving opponent committed the Unforced Error -> point to `last_shot["team"]`.
    """
    if not rally_shots:
        return {
            "winner_team": "A",
            "outcome_type": "unforced_error",
            "decisive_slot": 2,
            "decisive_team": "B",
            "reason": "empty_rally",
            "smash_teams": set(),
            "lob_teams": set(),
            "effective_lob_teams": set(),
        }

    last_s = rally_shots[-1]
    hitter_team = last_s["team"]
    hitter_slot = int(last_s["slot"])
    opp_team = opponent_team(hitter_team)
    opp_slots = (2, 3) if hitter_team == "A" else (0, 1)

    teknik_guess = last_s.get("teknik_guess") or last_s.get("teknik") or "Forehand"
    speed_mps = float(last_s.get("ball_speed_mps") or 7.5)
    hitter_pos = last_s.get("player_court_m") or [5.0, 15.0 if hitter_team == "A" else 5.0]
    hitter_dnet = abs(float(hitter_pos[1]) - 10.0)
    hitter_dback = (20.0 - float(hitter_pos[1])) if hitter_team == "A" else float(hitter_pos[1])

    # Track smash and lob attempts across the rally for Smash Conversion & Lob Effectiveness
    smash_teams: set[str] = set()
    lob_teams: set[str] = set()
    effective_lob_teams: set[str] = set()

    for idx, sh in enumerate(rally_shots):
        tg = sh.get("teknik_guess") or sh.get("teknik") or ""
        tm = sh["team"]
        if tg in {"Smash datar", "Smash x3 / x4", "Víbora", "Bandeja", "Bajada", "Rulo", "Gancho", "Overhead"}:
            smash_teams.add(tm)
        if tg == "Lob":
            lob_teams.add(tm)
            # A lob is tactically effective when it pushes the opponent off the net (next hit >= 4.6 m
            # from net and not an attacking smash kill), or ends the rally in the lobber's favour.
            nxt = rally_shots[idx + 1] if idx + 1 < len(rally_shots) else None
            if nxt is not None:
                nxt_pos = nxt.get("player_court_m") or [5.0, 5.0]
                nxt_dnet = abs(float(nxt_pos[1]) - 10.0)
                nxt_tg = nxt.get("teknik_guess") or nxt.get("teknik") or ""
                if nxt_dnet >= 4.6 and nxt_tg not in {"Smash datar", "Smash x3 / x4", "Víbora"}:
                    effective_lob_teams.add(tm)

    # Locate final POST-HIT ball court position (strictly > 0.22 s after the last hit contact!)
    end_rec = _nearest_record(records, min(rally_end_sec + 0.35, float(last_s["sec"]) + 1.2))
    if terminal_ball_m is None and records:
        post_balls = [
            r["ball_m"]
            for r in records
            if float(last_s["sec"]) + 0.22 < r["sec"] <= rally_end_sec + 0.9 and r.get("ball_m") is not None
        ]
        if post_balls:
            terminal_ball_m = post_balls[-1]

    opp_players = []
    if end_rec and end_rec.get("players"):
        for sl in opp_slots:
            p = end_rec["players"][sl]
            if p is not None and p.get("court_m"):
                opp_players.append((sl, p["court_m"]))

    nearest_opp_slot = opp_slots[0] if hitter_pos[0] < 5.0 else opp_slots[1]
    nearest_opp_dist = 3.2
    avg_opp_dnet = 5.5
    if opp_players:
        avg_opp_dnet = float(np.mean([abs(cm[1] - 10.0) for _sl, cm in opp_players]))
        if terminal_ball_m is not None:
            bx, by = float(terminal_ball_m[0]), float(terminal_ball_m[1])
            nearest_opp_slot, nearest_opp_cm = min(
                opp_players, key=lambda it: math.hypot(it[1][0] - bx, it[1][1] - by)
            )
            nearest_opp_dist = math.hypot(nearest_opp_cm[0] - bx, nearest_opp_cm[1] - by)
        else:
            # Project across net along line from hitter toward center/diagonal
            target_x = 10.0 - float(hitter_pos[0]) * 0.65
            nearest_opp_slot, nearest_opp_cm = min(
                opp_players, key=lambda it: abs(it[1][0] - target_x)
            )
            nearest_opp_dist = abs(nearest_opp_cm[0] - target_x) + 0.8

    is_attacking = (
        teknik_guess in ATTACKING_OVERHEADS
        or teknik_guess in NET_ATTACK_SHOTS
        or speed_mps >= 10.5
        or hitter_dnet <= 3.8
    )

    # Check explicit ball terminal coordinates when observed
    if terminal_ball_m is not None:
        bx, by = float(terminal_ball_m[0]), float(terminal_ball_m[1])
        still_own_side = (hitter_team == "A" and by >= 9.15) or (hitter_team == "B" and by <= 10.85)
        out_of_bounds = bx < -0.35 or bx > 10.35 or by < -0.45 or by > 20.45

        # 1. Net / failed to cross net
        if still_own_side and rally_end_sec - float(last_s["sec"]) <= 1.8:
            last_s["is_winner"] = False
            return {
                "winner_team": opp_team,
                "outcome_type": "unforced_error",
                "decisive_slot": hitter_slot,
                "decisive_team": hitter_team,
                "reason": "net_or_own_side",
                "smash_teams": smash_teams,
                "lob_teams": lob_teams,
                "effective_lob_teams": effective_lob_teams,
            }

        # 2. Out of bounds (unless it was a high-speed smash x3/x4 bouncing out after landing in!)
        if out_of_bounds and not (teknik_guess in {"Smash datar", "Smash x3 / x4"} and speed_mps >= 11.2):
            last_s["is_winner"] = False
            return {
                "winner_team": opp_team,
                "outcome_type": "unforced_error",
                "decisive_slot": hitter_slot,
                "decisive_team": hitter_team,
                "reason": "out_of_bounds",
                "smash_teams": smash_teams,
                "lob_teams": lob_teams,
                "effective_lob_teams": effective_lob_teams,
            }

        # 3. Ball crossed cleanly into opponent's valid court!
        if is_attacking and nearest_opp_dist >= 2.15:
            last_s["is_winner"] = True
            return {
                "winner_team": hitter_team,
                "outcome_type": "winner",
                "decisive_slot": hitter_slot,
                "decisive_team": hitter_team,
                "reason": "clean_attack_winner",
                "smash_teams": smash_teams,
                "lob_teams": lob_teams,
                "effective_lob_teams": effective_lob_teams,
            }

        if not is_attacking and nearest_opp_dist <= 2.35:
            # Neutral ball landed right at an opponent who failed to put it back in play
            last_s["is_winner"] = False
            return {
                "winner_team": hitter_team,
                "outcome_type": "unforced_error",
                "decisive_slot": nearest_opp_slot,
                "decisive_team": opp_team,
                "reason": "receiver_missed_return",
                "smash_teams": smash_teams,
                "lob_teams": lob_teams,
                "effective_lob_teams": effective_lob_teams,
            }

    # Fallback when terminal ball coordinate wasn't directly captured (e.g. fast near-court play):
    # Distinguish high-percentage net/overhead attacks vs deep defensive scrambles
    if is_attacking and hitter_dback >= 3.2 and (nearest_opp_dist >= 2.2 or avg_opp_dnet >= 5.6):
        last_s["is_winner"] = True
        return {
            "winner_team": hitter_team,
            "outcome_type": "winner",
            "decisive_slot": hitter_slot,
            "decisive_team": hitter_team,
            "reason": "net_dominance_winner",
            "smash_teams": smash_teams,
            "lob_teams": lob_teams,
            "effective_lob_teams": effective_lob_teams,
        }

    if hitter_dback <= 2.6 or (not is_attacking and hitter_dnet >= 4.5 and hitter_dnet <= 6.6):
        # Pressured back-glass scramble or deadzone shot -> hitter unforced/forced error
        last_s["is_winner"] = False
        return {
            "winner_team": opp_team,
            "outcome_type": "unforced_error",
            "decisive_slot": hitter_slot,
            "decisive_team": hitter_team,
            "reason": "defensive_or_deadzone_error",
            "smash_teams": smash_teams,
            "lob_teams": lob_teams,
            "effective_lob_teams": effective_lob_teams,
        }

    # Controlled shot into opponent court where receiver failed to return
    last_s["is_winner"] = False
    return {
        "winner_team": hitter_team,
        "outcome_type": "unforced_error",
        "decisive_slot": nearest_opp_slot,
        "decisive_team": opp_team,
        "reason": "opponent_return_error",
        "smash_teams": smash_teams,
        "lob_teams": lob_teams,
        "effective_lob_teams": effective_lob_teams,
    }


def segment_color_tracker_rallies(
    records: Sequence[dict],
    max_gap_sec: float = 3.2,
    min_rally_sec: float = 1.8,
) -> list[list[tuple[int, float, list[float], list[float] | None]]]:
    """
    Segments 3–5 fps `records` (when 30 fps TrackNet `ball_track.json` is unavailable) into clean
    individual points, filtering out stationary/bounced pre-serve balls and splitting when players
    reset to serve formation between points so consecutive points never merge into 45–55 s mega-rallies.
    """
    moving_obs: list[tuple[int, float, list[float], list[float] | None]] = []
    prev_bm: list[float] | None = None
    prev_sec = -999.0

    for idx, r in enumerate(records):
        bm = r.get("ball_m")
        if bm is None:
            continue
        sec = float(r["sec"])
        dt = sec - prev_sec
        # Filter out stationary ball held/bounced on one spot before serving (e.g. < 0.75 m move in <= 1.2 s)
        if prev_bm is not None and 0 < dt <= 1.2:
            disp = math.hypot(float(bm[0]) - float(prev_bm[0]), float(bm[1]) - float(prev_bm[1]))
            if disp < 0.75 and (float(bm[1]) >= 15.2 or float(bm[1]) <= 4.8):
                prev_bm = bm
                prev_sec = sec
                continue
        moving_obs.append((idx, sec, bm, r.get("ball_px")))
        prev_bm = bm
        prev_sec = sec

    raw_groups: list[list[tuple[int, float, list[float], list[float] | None]]] = []
    cur: list[tuple[int, float, list[float], list[float] | None]] = []

    for item in moving_obs:
        if not cur:
            cur = [item]
            continue
        gap = item[1] - cur[-1][1]
        cur_dur = item[1] - cur[0][1]
        # Split on normal point break (> max_gap_sec), OR on medium pause (>= 2.1 s) once rally is already >= 12 s
        if gap > max_gap_sec or (cur_dur >= 12.0 and gap >= 2.1):
            if len(cur) >= 3 and (cur[-1][1] - cur[0][1]) >= min_rally_sec:
                raw_groups.append(cur)
            cur = [item]
        else:
            cur.append(item)

    if len(cur) >= 3 and (cur[-1][1] - cur[0][1]) >= min_rally_sec:
        raw_groups.append(cur)

    # Further split any abnormally long group (> 24 s) at internal dead-ball / low-speed reset valleys
    final_rallies: list[list[tuple[int, float, list[float], list[float] | None]]] = []
    for grp in raw_groups:
        if (grp[-1][1] - grp[0][1]) <= 24.0 or len(grp) < 8:
            final_rallies.append(grp)
            continue

        # Find internal pause candidates (>= 1.35 s gap or players walking slowly back to baseline)
        sub: list[tuple[int, float, list[float], list[float] | None]] = [grp[0]]
        for item in grp[1:]:
            gap = item[1] - sub[-1][1]
            sub_dur = sub[-1][1] - sub[0][1]
            if sub_dur >= 9.5 and gap >= 1.35:
                if len(sub) >= 3:
                    final_rallies.append(sub)
                sub = [item]
            else:
                sub.append(item)
        if len(sub) >= 3 and (sub[-1][1] - sub[0][1]) >= min_rally_sec:
            final_rallies.append(sub)

    return final_rallies


def build_player_kde_heatmap(
    obs_pts_m: Sequence[Sequence[float]],
    slot: int,
    cols: int = 24,
    rows: int = 48,
    sigma_cells: float = 2.35,
) -> tuple[list[list[int]], list[dict]]:
    """
    Builds a smooth 2D Gaussian KDE activity grid (`rows x cols`, integer weights `0..100`) on a
    full vertical Padel court (`10 m x 20 m`), matching `docs/AI_SUM/2.webp`:
      - Every player is mapped onto the BOTTOM half of the vertical court (`y` in `50%..100%`,
        with `y = 50%` at the net and `y = 100%` at their own back glass) so two teammates can be
        compared side-by-side (`Rayhan` left court vs `Rifki` right court).
      - Team A (`slot` 0, 1, near camera facing net): `x_m` 0..10 -> left..right (`0..cols-1`),
        `y_m` 10..20 -> net..back-glass (`rows/2 .. rows-1`).
      - Team B (`slot` 2, 3, far court): mirrored into their own facing-the-net perspective or kept
        aligned to their left/right court slot (`slot 2` left, `slot 3` right), `y_m` 10..0 ->
        net..back-glass (`rows/2 .. rows-1`).
    Also returns `spots` (`AiHeatSpot[]`) for backward compatibility.
    """
    grid = np.zeros((rows, cols), dtype=np.float64)
    if not obs_pts_m:
        return [[0] * cols for _ in range(rows)], []

    arr = np.asarray(obs_pts_m, dtype=np.float64)
    if slot in (0, 1):
        norm_x = np.clip(arr[:, 0] / 10.0, 0.02, 0.98)
        norm_y = np.clip(0.50 + (arr[:, 1] - 10.0) / 20.0, 0.48, 0.985)
    else:
        # Keep slot 2 (kiri) on left and slot 3 (kanan) on right so side-by-side pair matches court layout
        norm_x = np.clip(arr[:, 0] / 10.0, 0.02, 0.98)
        norm_y = np.clip(0.50 + (10.0 - arr[:, 1]) / 20.0, 0.48, 0.985)

    gx = np.clip((norm_x * (cols - 1)).round().astype(int), 0, cols - 1)
    gy = np.clip((norm_y * (rows - 1)).round().astype(int), 0, rows - 1)
    np.add.at(grid, (gy, gx), 1.0)

    ksize = int(math.ceil(sigma_cells * 3.0)) * 2 + 1
    blurred = cv2.GaussianBlur(grid, (ksize, ksize), sigmaX=sigma_cells, sigmaY=sigma_cells)
    peak = float(blurred.max())
    if peak > 1e-9:
        # Slight gamma compression (0.85) brings out medium-activity green transitions around red hotspots
        norm_grid = np.power(np.clip(blurred / peak, 0.0, 1.0), 0.85)
    else:
        norm_grid = blurred

    int_grid: list[list[int]] = [
        [int(round(float(val) * 100.0)) for val in row]
        for row in norm_grid
    ]

    # Extract up to 6 local peaks as backward-compatible `AiHeatSpot[]`
    spots: list[dict] = []
    work = norm_grid.copy()
    for _ in range(6):
        idx = int(np.argmax(work))
        ry, rx = divmod(idx, cols)
        val = float(work[ry, rx])
        if val < 0.22:
            break
        spots.append({
            "x": round((rx + 0.5) / cols * 100.0, 1),
            "y": round((ry + 0.5) / rows * 100.0, 1),
            "weight": round(min(0.98, val), 2),
        })
        # Suppress neighbourhood around selected peak
        y0, y1 = max(0, ry - 4), min(rows, ry + 5)
        x0, x1 = max(0, rx - 4), min(cols, rx + 5)
        work[y0:y1, x0:x1] *= 0.25

    return int_grid, spots
