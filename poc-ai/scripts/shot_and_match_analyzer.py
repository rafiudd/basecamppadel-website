#!/usr/bin/env python3
"""
Basecamp Video Analytics PoC — Shot Classification (Master Teknik), Match Statistics,
& Gemini Multimodal Performance Analysis Generator.

Reads:
- `poc-ai/configs/master_teknik_prod.json` (41 active skills read-only from PROD MongoDB)
- `poc-ai/outputs/full_match_tracks.json` (frame-level 4-player court meters, 13-kp pose, ball trajectory)
- `poc-ai/outputs/model_benchmarks.json` & `poc-ai/outputs/imu_shot_benchmark.json`
- `poc-ai/raw_videos/single_match_full.mp4` (for extracting real moment thumbnails & multimodal strips)
- `.env.local` (`GEMINI_API_KEY`)

Writes:
- `public/poc-ai/thumbs/*.jpg` (real video thumbnails for highlight moments)
- `src/data/poc-ai-result.json` (complete data contract for `src/lib/basecampAi.ts` + PoC benchmark metadata)

Job mode (`--job poc-ai/jobs/<id>`): reads `<job>/tracks.json` + `<job>/calibration.json` (and the
TrackNet ball track `<job>/ball_track.json` when there is one: shots & rallies then come from
shot_detection.py instead of the 3 fps colour-ball rule below), takes titles,
venue, player names and the official score from job.json, and writes `<job>/result.json` and
`<job>/media/thumbs/`. Media URLs in that result are relative to the job folder (`media/...`);
the website prefixes them with its own media route.
"""
import argparse
import json
import os
import sys
import time
from collections import Counter
from pathlib import Path
from typing import List

import cv2
import numpy as np
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parent))
from point_outcome import (
    build_player_kde_heatmap,
    detect_overlay_scoreboard_activity,
    evaluate_rally_point_outcome,
    infer_rally_server,
    segment_color_tracker_rallies,
    smooth_americano_servers,
)

MASTER_TEKNIK_PATH = Path("poc-ai/configs/master_teknik_prod.json")

# Sanity guards for the colour-based ball tracker. On the C2 camera the ball is found in ~40% of the
# sampled frames; when it is "found" in far more, the tracker is locking onto other yellow-green
# pixels (turf glare, skin, clothing), pauses between points vanish and whole games merge into one
# "rally" (seen on a phone/DroidCam recording: 92% of frames, 3 rallies, one of 293 shots).
BALL_UNRELIABLE_RATE = 0.70
# A padel rally rarely goes past ~30 shots or ~60 s; longer ones are tracker artefacts.
MAX_PLAUSIBLE_RALLY_SHOTS = 40
MAX_PLAUSIBLE_RALLY_SEC = 90.0
TRACKS_PATH = Path("poc-ai/outputs/full_match_tracks.json")
BENCH_PATH = Path("poc-ai/outputs/model_benchmarks.json")
IMU_BENCH_PATH = Path("poc-ai/outputs/imu_shot_benchmark.json")
FULL_VIDEO = Path("poc-ai/raw_videos/single_match_full.mp4")
THUMBS_DIR = Path("public/poc-ai/thumbs")
OUT_JSON = Path("src/data/poc-ai-result.json")

# Pixel thresholds of the original C2 camera; job mode replaces them from the calibration geometry.
LOB_BALL_Y = 208.0        # ball above this pixel row (far half) counts as a high lob
WRIST_PX = 52.0           # ball within this many px of a wrist counts as "at the racket"
WRIST_PX_DIV = 60.0
THUMB_CROP_Y = 396        # thumbnails are cut above the OBS score bar
THUMB_URL_PREFIX = "/poc-ai/thumbs/"

# Match/session metadata written into the UI contract. Defaults = the original YouTube PoC match.
META = {
    "match_id": "poc-M1",
    "session_id": "poc-session-1",
    "date": "2026-11-14",
    "event_title": "Basecamp Padel Battle",
    "session_title": "Basecamp Padel Battle (PoC AI Real Video)",
    "match_label": "Match 1 (PoC YouTube)",
    "kind": "kompetisi",
    "venue": "Padel Hubz",
    "court": "Court 2",
    "time_range": "Menit 29:50–39:45 (Stream)",
    "duration_label": "09:55",
    "video_url": "/poc-ai/match_tracking.mp4",
    "video2d_url": "/poc-ai/match_2d.mp4",
    "href_event": "/ai-demo?source=poc",
    "href_match": "/ai-demo/match?source=poc",
    "official_sets": None,  # [{"a": 6, "b": 4}, ...] when the real score is known
    "source_video": {
        "youtubeUrl": "https://www.youtube.com/watch?v=BMZvTDYtdYs",
        "title": "Basecamp Padel Battle At Padel Hubz C2",
        "isolatedMatchWindow": "29:50 – 39:45 (595 detik / 1 match utuh)",
        "venue": "Padel Hubz",
        "court": "Court 2",
    },
}

# Player display labels for the 4 detected court positions (unclaimed neutral + jersey identifier)
PLAYER_SLOTS = [
    {"id": "poc-p1", "name": "Pemain A1 (#5 Abu)", "short": "Pemain A1", "team": "A", "position": "kiri"},
    {"id": "poc-p2", "name": "Pemain A2 (Hitam)", "short": "Pemain A2", "team": "A", "position": "kanan"},
    {"id": "poc-p3", "name": "Pemain B1 (Kiri)", "short": "Pemain B1", "team": "B", "position": "kiri"},
    {"id": "poc-p4", "name": "Pemain B2 (Kanan)", "short": "Pemain B2", "team": "B", "position": "kanan"},
]

# UI statKey mapping for MatchView tappable team comparison bars
TEKNIK_TO_STATKEY = {
    "Smash datar": "smash",
    "Smash x3 / x4": "smash",
    "Rulo": "smash",
    "Gancho": "smash",
    "Bandeja": "bandeja",
    "Víbora": "bandeja",
    "Volley FH": "volley",
    "Volley BH": "volley",
    "Block": "volley",
    "Dejada (drop volley)": "volley",
    "Lob": "lob",
    "Backwall FH": "wall",
    "Backwall BH": "wall",
    "Bajada": "wall",
    "Side wall": "wall",
    "Double glass": "wall",
    "Contrapared": "wall",
    "Chiquita": "variasi",
    "Passing shot": "variasi",
    "Forehand": "groundstroke",
    "Backhand": "groundstroke",
    "Transisi": "groundstroke",
    "Defense": "groundstroke",
    "Servis": "servis",
    "Return servis": "servis",
}


class PlayerAiCoachingInsight(BaseModel):
    slot_index: int = Field(description="Player slot index 0..3")
    playstyle_tag: str = Field(description="Short Indonesian badge (2-3 words), e.g. 'Jago back wall', 'Raja net', 'Tukang smash', 'Pengatur tempo'")
    coach_note: str = Field(description="2-3 sentences in warm, actionable Basecamp Coach Indonesian style evaluating strengths and 1 concrete drill based on Master Teknik")
    recommended_drills: List[str] = Field(description="2 concrete practice focus items referencing Master Teknik names")


class MatchAiAnalysisSchema(BaseModel):
    match_summary_id: str = Field(description="2-3 sentence Indonesian tactical summary of how this single match unfolded")
    players: List[PlayerAiCoachingInsight]


def load_env_key() -> str | None:
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"]
    for p in [Path(".env.local"), Path(".env")]:
        if p.exists():
            for line in p.read_text().splitlines():
                if line.startswith("GEMINI_API_KEY="):
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    os.environ["GEMINI_API_KEY"] = val
                    return val
    return None


def fmt_mmss(sec: float) -> str:
    s = max(0, int(round(sec)))
    return f"{s // 60:02d}:{s % 60:02d}"


def classify_shot_master_teknik(
    player_rec: dict,
    slot: int,
    ball_px: list | None,
    ball_m: list | None,
    next_ball_m: list | None,
    ball_speed_mps: float,
    is_first_in_rally: bool,
    is_second_in_rally: bool,
    flight_dt: float,
    valid_names: set[str],
) -> str:
    """
    Maps a detected player-ball impact into an exact active technique name from `PROD.coaching_skills`.
    Keypoint indices (`PlayerKeypoints.KEYPOINTS_NAMES`):
      0:left_foot, 1:right_foot, 2:torso, 3:right_shoulder, 4:left_shoulder,
      5:head, 6:neck, 7:left_hand, 8:right_hand, 9:right_knee, 10:left_knee,
      11:right_elbow, 12:left_elbow
    """
    xm, ym = player_rec["court_m"]
    dist_to_net = abs(ym - 10.0)
    dist_to_backwall = (20.0 - ym) if slot in (0, 1) else ym
    near_sidewall = xm <= 1.25 or xm >= 8.75

    kps = player_rec.get("kps")
    is_overhead = False
    is_forehand_side = True
    if kps and len(kps) >= 11:
        head_y = kps[0][1]
        l_sh_x, l_sh_y = kps[5]
        r_sh_x, r_sh_y = kps[6]
        l_hd_x, l_hd_y = kps[9]
        r_hd_x, r_hd_y = kps[10]
        shoulder_y = min(y for y in (r_sh_y, l_sh_y) if y > 1) if (r_sh_y > 1 or l_sh_y > 1) else 999
        active_hand_y = min(y for y in (r_hd_y, l_hd_y) if y > 1) if (r_hd_y > 1 or l_hd_y > 1) else 999
        if head_y > 1 and active_hand_y < head_y + 6:
            is_overhead = True
        elif shoulder_y < 900 and active_hand_y < shoulder_y - 3 and dist_to_net < 6.8:
            is_overhead = True

        # Forehand vs Backhand orientation (accounting for camera viewing back of Tim A vs front of Tim B)
        if r_hd_x > 1 and r_sh_x > 1 and l_sh_x > 1:
            body_mid_x = 0.5 * (r_sh_x + l_sh_x)
            if slot in (0, 1):  # Near team facing away from camera: right side of screen is right hand (FH)
                is_forehand_side = r_hd_x >= body_mid_x - 3
            else:  # Far team facing camera: left side of screen is their right hand (FH)
                is_forehand_side = r_hd_x <= body_mid_x + 3

    # 1. Serve & Return
    if is_first_in_rally and dist_to_net >= 5.2:
        return "Servis"
    if is_second_in_rally and dist_to_net >= 4.8:
        return "Return servis"

    # 2. High-arc Lob (ball high in image y < 210 or slow high cross-net flight_dt >= 1.35s)
    if (ball_px and ball_px[1] < LOB_BALL_Y and dist_to_net > 3.5) or (flight_dt >= 1.38 and dist_to_net > 4.2 and not is_overhead):
        return "Lob"

    # 3. Overhead family (Smash x3/x4, Smash datar, Bandeja, Víbora)
    if is_overhead:
        if dist_to_backwall <= 3.0:
            return "Bajada"
        if ball_speed_mps >= 12.2:
            return "Smash x3 / x4"
        if ball_speed_mps >= 9.4:
            return "Smash datar"
        if ball_speed_mps >= 7.2:
            return "Víbora"
        return "Bandeja"

    # 4. Back-glass / Side-wall family
    if dist_to_backwall <= 2.95:
        if near_sidewall:
            return "Double glass"
        return "Backwall FH" if is_forehand_side else "Backwall BH"
    if near_sidewall and dist_to_net > 3.8:
        return "Side wall"

    # 5. Net zone family (Volley FH, Volley BH, Block, Dejada)
    if dist_to_net <= 3.95:
        if ball_speed_mps <= 3.8:
            return "Dejada (drop volley)"
        if ball_speed_mps >= 11.0:
            return "Block"
        return "Volley FH" if is_forehand_side else "Volley BH"

    # 6. Tactical Variations & Groundstrokes
    if ball_speed_mps <= 4.4 and next_ball_m and abs(next_ball_m[1] - 10.0) <= 3.2:
        return "Chiquita"
    if ball_speed_mps >= 10.6 and (xm <= 2.0 or xm >= 8.0):
        return "Passing shot"

    cand = "Forehand" if is_forehand_side else "Backhand"
    return cand if cand in valid_names else "Forehand"


def fmt_duration_human(sec: float) -> str:
    total_s = max(0, int(round(sec)))
    hrs = total_s // 3600
    mins = (total_s % 3600) // 60
    rem_s = total_s % 60
    if hrs > 0:
        return f"{hrs}h {mins:02d}m"
    if mins > 0:
        return f"{mins}m {rem_s:02d}s" if mins < 20 and rem_s > 0 else f"{mins}m"
    return f"{rem_s}s"


def detect_shots_and_rallies(records: list[dict], valid_teknik_names: set[str]) -> tuple[list[dict], list[dict]]:
    """
    Extracts shot impacts, rally boundaries, Americano service rotation, and 100% local point
    outcomes (`winner` vs `unforced_error`) from the court + pose + ball stream.
    """
    rallies = segment_color_tracker_rallies(records)

    shots = []
    rally_summaries = []
    raw_servers: list[tuple[str, str, float]] = []

    for r_idx, rally in enumerate(rallies):
        r_start = rally[0][1]
        r_end = rally[-1][1]
        rally_shots = []
        last_hit_sec = -999.0
        last_team = None

        for k, (rec_i, sec, bm, bpx) in enumerate(rally):
            rec = records[rec_i]
            best_slot = None
            best_dist = 999.0
            for s in range(4):
                p = rec["players"][s]
                if p is None:
                    continue
                dm = float(np.hypot(p["court_m"][0] - bm[0], p["court_m"][1] - bm[1]))
                if bpx and p.get("kps") and len(p["kps"]) >= 11:
                    for h_idx in (9, 10):
                        hx, hy = p["kps"][h_idx]
                        if hx > 1 and hy > 1:
                            d_px = float(np.hypot(hx - bpx[0], hy - bpx[1]))
                            if d_px < WRIST_PX:
                                dm = min(dm, 1.1 + d_px / WRIST_PX_DIV)
                if dm < best_dist:
                    best_dist = dm
                    best_slot = s

            if best_slot is None or best_dist > 3.5:
                continue

            team = "A" if best_slot in (0, 1) else "B"
            min_gap = 0.65 if team != last_team else 1.30
            if (sec - last_hit_sec) < min_gap:
                continue

            next_bm = rally[k + 1][2] if k + 1 < len(rally) else None
            next_sec = rally[k + 1][1] if k + 1 < len(rally) else (sec + 0.6)
            dt = max(0.2, next_sec - sec)
            if next_bm is not None:
                step_ball_m = float(np.hypot(next_bm[0] - bm[0], next_bm[1] - bm[1]))
                ball_speed = min(24.0, step_ball_m / dt * 1.35)
            else:
                ball_speed = 7.5

            shot_in_rally_idx = len(rally_shots)
            teknik = classify_shot_master_teknik(
                player_rec=rec["players"][best_slot],
                slot=best_slot,
                ball_px=bpx,
                ball_m=bm,
                next_ball_m=next_bm,
                ball_speed_mps=ball_speed,
                is_first_in_rally=(shot_in_rally_idx == 0),
                is_second_in_rally=(shot_in_rally_idx == 1 and team != last_team),
                flight_dt=dt,
                valid_names=valid_teknik_names,
            )

            shot_obj = {
                "id": f"shot-{len(shots)+1:03d}",
                "rally_id": len(rally_summaries) + 1,
                "sec": round(sec, 2),
                "time": fmt_mmss(sec),
                "slot": best_slot,
                "player_name": PLAYER_SLOTS[best_slot]["short"],
                "team": team,
                "teknik": teknik,
                "teknik_guess": teknik,
                "statKey": TEKNIK_TO_STATKEY.get(teknik, "groundstroke"),
                "ball_speed_mps": round(ball_speed, 2),
                "player_court_m": rec["players"][best_slot]["court_m"],
                "is_winner": False,
            }
            rally_shots.append(shot_obj)
            last_hit_sec = sec
            last_team = team

        # Require at least 2 real/inferred contacts to count as an actual played point
        if len(rally_shots) < 2:
            continue

        shots.extend(rally_shots)
        last_s = rally_shots[-1]
        term_ball = rally[-1][2] if (rally and rally[-1][1] > float(last_s["sec"]) + 0.22) else None
        outcome = evaluate_rally_point_outcome(rally_shots, records, r_end, terminal_ball_m=term_ball)
        srv_team, srv_side, srv_conf = infer_rally_server(records, r_start, rally_shots[0])
        raw_servers.append((srv_team, srv_side, srv_conf))

        rally_summaries.append({
            "rally_id": len(rally_summaries) + 1,
            "start_sec": round(r_start, 2),
            "end_sec": round(r_end, 2),
            "duration_sec": round(r_end - r_start, 2),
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
    for r, st in zip(rally_summaries, smoothed_servers):
        r["server_team"] = st

    return shots, rally_summaries


def extract_thumbnails(moments: list[dict]):
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(FULL_VIDEO))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    for i, m in enumerate(moments[:12]):
        sec = max(0.5, float(m["startSec"]))
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(sec * fps))
        ok, frame = cap.read()
        if ok:
            # Crop above OBS bar or resize cleanly to 16:9 thumbnail (960 wide from a 720p+ source)
            size = (960, 540) if frame.shape[1] >= 1280 else (480, 270)
            thumb = cv2.resize(frame[:THUMB_CROP_Y, :], size, interpolation=cv2.INTER_AREA)
            fname = f"clip_{i+1:02d}.jpg"
            cv2.imwrite(str(THUMBS_DIR / fname), thumb, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
            m["thumbnailUrl"] = f"{THUMB_URL_PREFIX}{fname}"
    cap.release()


def generate_gemini_analysis(
    player_metrics: list[dict],
    team_stats: list[dict],
    master_skills: list[dict],
    sample_thumb_paths: list[Path],
) -> tuple[dict, dict]:
    """
    Calls Google Gemini Interactions API (`google-genai >= 3.5.0`) using user's GEMINI_API_KEY
    with multimodal match frames + quantitative telemetry + PROD Master Teknik list.
    Includes automatic model fallback across current Gemini 4 / 3.5 models.
    """
    api_key = load_env_key()
    if not api_key:
        # No key: finish with the template notes below instead of failing the whole analysis.
        print("GEMINI_API_KEY tidak ditemukan di .env.local/.env, catatan coach memakai template.", flush=True)
        candidate_models: list[str] = []
        last_err = "GEMINI_API_KEY missing"
    else:
        candidate_models = ["gemini-3.5-flash-lite", "gemini-4-carbon", "gemini-4-hydrogen"]
        last_err = None

    from google import genai
    import base64

    client = genai.Client(api_key=api_key) if api_key else None
    teknik_names = [s["name"] for s in master_skills if s["type"] == "teknik"]
    ingame_names = [s["name"] for s in master_skills if s["type"] == "in_game"]

    prompt_metrics = [
        {k: v for k, v in pm.items() if k not in ("heatmap_grid", "heatmap_spots", "top_shots")}
        for pm in player_metrics
    ]

    prompt_text = f"""
Kamu adalah Head Coach Padel di Basecamp Padel Indonesia yang menganalisis hasil tracking AI berbasis pencetakan poin (Point-Based Match Summary) dari 1 match penuh format Americano di {META['venue']} {META['court']}.
Gunakan Bahasa Indonesia yang santai, tajam, suportif, khas coach di lapangan (pakai kata 'kamu', hindari kalimat kaku terjemahan).

Daftar resmi Master Teknik & In-Game Basecamp Padel (DB PROD, hanya untuk referensi nama latihan):
- Teknik Pukulan: {', '.join(teknik_names)}
- Aspek In-Game: {', '.join(ingame_names)}

Statistik Pencetakan Poin Tim Match Ini:
{json.dumps(team_stats, ensure_ascii=False)}

Data Efisiensi Poin & Posisi Lapangan 4 Pemain (hasil YOLOv8-Pose + 2D Court Homography):
{json.dumps(prompt_metrics, ensure_ascii=False, indent=2)}

Tugas:
1. Buat `match_summary_id`: ringkasan taktis 2-3 kalimat tentang jalannya pencetakan poin match ini (siapa unggul di Points Won, Winners vs Unforced Errors, Service/Return Points, dan Net Control).
2. Untuk masing-masing pemain (`slot_index` 0, 1, 2, 3), buat:
   - `playstyle_tag` singkat (2-3 kata, contoh: 'Finisher tajam', 'Raja net', 'Minim error', 'Pengatur serangan', 'Tembok pertahanan').
   - `coach_note` (2-3 kalimat padat yang mengevaluasi kontribusi poinnya: jumlah Winners vs Unforced Errors, Shot Accuracy %, Net Control %, dan area main dominan, lalu 1 saran latihan taktis konkret sesuai nama di Master Teknik).
   - `recommended_drills`: 2 poin latihan singkat mengacu ke nama teknik/in-game di Master Teknik.
""".strip()

    inputs = []
    for p in sample_thumb_paths[:2]:
        if p.exists():
            b64 = base64.b64encode(p.read_bytes()).decode("ascii")
            inputs.append({"type": "image", "data": b64, "mime_type": "image/jpeg"})
    inputs.append({"type": "text", "text": prompt_text})

    for model_id in candidate_models:
        try:
            t0 = time.perf_counter()
            interaction = client.interactions.create(
                model=model_id,
                input=inputs,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": MatchAiAnalysisSchema.model_json_schema(),
                },
                store=False,
            )
            latency_s = round(time.perf_counter() - t0, 2)
            parsed = MatchAiAnalysisSchema.model_validate_json(interaction.output_text)
            return parsed.model_dump(), {
                "status": "success",
                "model_used": model_id,
                "latency_sec": latency_s,
                "multimodal_frames_attached": min(len(sample_thumb_paths), 2),
            }
        except Exception as e:
            print(f"Gemini model {model_id} fallback ({type(e).__name__}: {e})")
            last_err = str(e)
            time.sleep(1.0)

    # Deterministic fallback if all models return 503 simultaneously or key is absent
    fallback_players = []
    for pm in player_metrics:
        s = pm["slot"]
        fallback_players.append({
            "slot_index": s,
            "playstyle_tag": "Finisher di net" if pm["winners"] >= 3 and pm["net_pct"] >= 30 else ("Minim error" if pm["unforced_errors"] <= 2 else "Pejuang baseline"),
            "coach_note": (
                f"Kamu menyumbang {pm['winners']} Winners dengan akurasi pukulan {pm['shot_accuracy_pct']}% ({pm['unforced_errors']} Unforced Errors) dan daya jelajah {pm['distance_m']} m. "
                f"Penguasaan area depan net kamu di angka {pm['net_pct']}% — kurangi tertahan di deadzone ({pm['deadzone_pct']}%) supaya konversi poin tim makin tinggi."
            ),
            "recommended_drills": ["Positioning", "Transisi nyerang ↔ bertahan"],
        })
    return {
        "match_summary_id": "Pertandingan ditentukan oleh efisiensi konversi poin di area net serta disiplin menekan Unforced Errors saat menerima servis.",
        "players": fallback_players,
    }, {"status": "fallback", "error": last_err}


def parse_official_score(text: str | None) -> list[dict] | None:
    """'6-4' or '6-4, 3-6, 10-8' -> [{"a": 6, "b": 4}, ...]; None when empty or unreadable."""
    if not text:
        return None
    sets = []
    for part in str(text).replace("–", "-").replace("/", ",").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            a, b = (int(x.strip()) for x in part.split("-", 1))
        except ValueError:
            return None
        sets.append({"a": a, "b": b})
    return sets or None


def configure_job(job_dir: str) -> dict:
    """Job mode: point every path, threshold and metadata field at poc-ai/jobs/<id>/."""
    global TRACKS_PATH, BENCH_PATH, FULL_VIDEO, THUMBS_DIR, OUT_JSON, THUMB_URL_PREFIX
    global LOB_BALL_Y, WRIST_PX, WRIST_PX_DIV, THUMB_CROP_Y
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from job_common import fmt_mmss as _fmt, load_job, read_json

    job, P = load_job(job_dir)
    geom = read_json(P.calibration)["geometry"]
    clip_info = read_json(P.clip_info) if P.clip_info.exists() else {}

    TRACKS_PATH, FULL_VIDEO, THUMBS_DIR, OUT_JSON = P.tracks, P.clip, P.thumbs, P.result
    BENCH_PATH = P.root / "_no_bench.json"  # benchmarks are PoC-only
    THUMB_URL_PREFIX = "media/thumbs/"
    LOB_BALL_Y = float(geom["lob_ball_y"])
    WRIST_PX = float(geom["wrist_px"])
    WRIST_PX_DIV = float(geom["wrist_px_div"])
    THUMB_CROP_Y = int(geom["obs_top_y"]) - 1

    names = (job.get("players") or [])[:4]
    defaults = [("A", "kiri"), ("A", "kanan"), ("B", "kiri"), ("B", "kanan")]
    for i, (team, pos) in enumerate(defaults):
        custom = (names[i] or "").strip() if i < len(names) else ""
        label = custom or f"Pemain {team}{1 if pos == 'kiri' else 2}"
        PLAYER_SLOTS[i].update({"id": f"{job['id']}-p{i + 1}", "name": label, "short": label})

    start, end = float(job["startSec"]), float(job["endSec"])
    duration = clip_info.get("duration_sec") or (end - start)
    src = job["source"]
    META.update({
        "match_id": f"{job['id']}-M1",
        "session_id": f"{job['id']}-session",
        "date": job.get("date") or time.strftime("%Y-%m-%d"),
        "event_title": job.get("title") or "Rekaman lokal",
        "session_title": job.get("title") or "Rekaman lokal",
        "match_label": "Match 1",
        "kind": job.get("kind") or "mabar",
        "venue": job.get("venue") or "",
        "court": job.get("court") or "",
        "time_range": f"Menit {_fmt(start)}–{_fmt(end)}",
        "duration_label": _fmt(duration),
        "video_url": "media/match_tracking.mp4",
        "video2d_url": "media/match_2d.mp4",
        "official_sets": parse_official_score(job.get("officialScore")),
        "source_video": {
            "youtubeUrl": src.get("url") if src["type"] == "youtube" else None,
            "localFile": src.get("path") if src["type"] == "file" else None,
            "title": job.get("title"),
            "isolatedMatchWindow": f"{_fmt(start)} – {_fmt(end)} ({int(round(duration))} detik)",
            "venue": job.get("venue"),
            "court": job.get("court"),
        },
    })
    return job


def _hit_pose_sampler():
    """Dense pose of the hitter around each hit, from the job video (see hit_pose.py). None when
    the video or the pose model cannot be used: the classifier then falls back to the track poses."""
    if not FULL_VIDEO or not Path(FULL_VIDEO).exists():
        return None
    try:
        from hit_pose import sample_hit_poses
        from job_common import ensure_pose_model, pick_device

        device, model = pick_device(), ensure_pose_model()
    except Exception as e:  # noqa: BLE001
        print(f"Pose rapat di sekitar pukulan dilewati: {e}", flush=True)
        return None

    def run(requests: list[dict]) -> list[list[dict]]:
        t0 = time.time()
        print(f"Pose rapat di sekitar {len(requests)} pukulan ({device}) ...", flush=True)
        out = sample_hit_poses(FULL_VIDEO, requests, device, model)
        print(f"Pose rapat selesai dalam {time.time() - t0:.0f} dtk, {sum(1 for o in out if o)} pukulan dapat pose", flush=True)
        return out

    return run


def main(job_dir: str | None = None):
    job = configure_job(job_dir) if job_dir else None
    master = json.loads(MASTER_TEKNIK_PATH.read_text(encoding="utf-8"))
    tracks = json.loads(TRACKS_PATH.read_text(encoding="utf-8"))
    if job:
        bench = {"full_match_execution": {k: v for k, v in tracks.items() if k != "records"}}
        imu_bench = {}
    else:
        bench = json.loads(BENCH_PATH.read_text()) if BENCH_PATH.exists() else {}
        imu_bench = json.loads(IMU_BENCH_PATH.read_text()) if IMU_BENCH_PATH.exists() else {}

    valid_teknik_names = {s["name"] for s in master["skills"] if s["type"] == "teknik"}
    records = tracks["records"]

    # Shots & rallies: from the 30 fps TrackNet ball track when the job has one (see
    # shot_detection.py), else the older rule on the 3 fps colour-ball records.
    ball_track_path = Path(job_dir) / "ball_track.json" if job_dir else None
    inferred_shots = 0
    if ball_track_path is not None and ball_track_path.exists():
        from shot_detection import detect as detect_from_ball_track

        shots, rallies, dbg = detect_from_ball_track(
            json.loads(ball_track_path.read_text(encoding="utf-8")),
            records,
            json.loads((Path(job_dir) / "calibration.json").read_text(encoding="utf-8")),
            valid_teknik_names,
            [PLAYER_SLOTS[i]["short"] for i in range(4)],
            {s["name"]: s["category"] for s in master["skills"] if s["type"] == "teknik"},
            _hit_pose_sampler(),
        )
        for sh in shots:
            # stats count the best guess; the label may be the category when the technique is not sure
            sh["statKey"] = TEKNIK_TO_STATKEY.get(sh["teknik_guess"], "groundstroke")
            sh.pop("_feats", None)
        inferred_shots = sum(1 for sh in shots if sh.get("detected") == "inferred")
        shot_detector = "tracknet"
        print(f"Pukulan dari lintasan bola TrackNet: {dbg}")
    else:
        shots, rallies = detect_shots_and_rallies(records, valid_teknik_names)
        shot_detector = "color"
    print(f"Detected {len(shots)} Master Teknik shots across {len(rallies)} rallies!")

    # Ball-tracking quality: flag a video where the colour tracker can't be trusted, and keep
    # impossible rallies out of the moments / long-rally stats.
    ball_rate = sum(1 for r in records if r.get("ball_m") is not None) / max(1, len(records))
    ball_reliable = ball_rate <= BALL_UNRELIABLE_RATE
    for r in rallies:
        r["plausible"] = r["shot_count"] <= MAX_PLAUSIBLE_RALLY_SHOTS and r["duration_sec"] <= MAX_PLAUSIBLE_RALLY_SEC
    implausible = sum(1 for r in rallies if not r["plausible"])
    quality_warnings = []
    if not ball_reliable:
        quality_warnings.append(
            f"Bola terdeteksi di {ball_rate:.0%} frame (normal ±30–50%): pelacak bola kemungkinan menangkap benda lain "
            "(pantulan lampu, kulit, baju). Pukulan, teknik, rally dan skor tebakan di video ini tidak bisa dipercaya; "
            "posisi & gerak pemain tetap valid."
        )
    if implausible:
        quality_warnings.append(
            f"{implausible} dari {len(rallies)} rally tidak wajar (> {MAX_PLAUSIBLE_RALLY_SHOTS} pukulan atau > "
            f"{MAX_PLAUSIBLE_RALLY_SEC:.0f} dtk) dan tidak ditampilkan sebagai momen."
        )
    for w in quality_warnings:
        print("PERINGATAN:", w)

    # Plausible points (rallies) used for all point-based statistics
    valid_rallies = [r for r in rallies if r["plausible"]] or list(rallies)
    valid_rally_ids = {r["rally_id"] for r in valid_rallies}
    valid_shots = [sh for sh in shots if sh["rally_id"] in valid_rally_ids] or list(shots)

    # Score hierarchy:
    #   1. Admin `official_sets` (when explicitly entered in Studio AI)
    #   2. Video OBS overlay scoreboard ONLY when active (ignored automatically if stagnant 0-0!)
    #   3. 100% local video rally-point calculation (Stage 1 Americano: 1 rally = 1 point)
    overlay_info = detect_overlay_scoreboard_activity(str(FULL_VIDEO), THUMB_CROP_Y + 1)
    pts_a = sum(1 for r in valid_rallies if r["winner_team"] == "A")
    pts_b = sum(1 for r in valid_rallies if r["winner_team"] == "B")
    total_pts = max(1, pts_a + pts_b)

    if META["official_sets"]:
        score_sets = META["official_sets"]
        score_source = "resmi"
        score_mode = "sets" if len(score_sets) > 1 or max(score_sets[0]["a"], score_sets[0]["b"]) <= 7 else "americano"
    else:
        # Stage 1 Americano concept: 1 point per rally directly (ignored if overlay is stagnant 0-0)
        score_sets = [{"a": pts_a, "b": pts_b}]
        score_source = "americano_ai"
        score_mode = "americano"
    score_label = ", ".join(f"{st['a']}–{st['b']}" for st in score_sets)

    # Attribute winners and unforced errors per player slot & per team from point outcomes
    slot_winners = Counter(
        int(r["decisive_slot"])
        for r in valid_rallies
        if r.get("outcome_type") == "winner" and r.get("decisive_slot") is not None
    )
    slot_errors = Counter(
        int(r["decisive_slot"])
        for r in valid_rallies
        if r.get("outcome_type") == "unforced_error" and r.get("decisive_slot") is not None
    )

    winners_a = sum(1 for r in valid_rallies if r.get("outcome_type") == "winner" and r["winner_team"] == "A")
    winners_b = sum(1 for r in valid_rallies if r.get("outcome_type") == "winner" and r["winner_team"] == "B")
    errors_a = sum(1 for r in valid_rallies if r.get("outcome_type") == "unforced_error" and r.get("decisive_team") == "A")
    errors_b = sum(1 for r in valid_rallies if r.get("outcome_type") == "unforced_error" and r.get("decisive_team") == "B")

    # Compute per-player spatial zones, smooth KDE heatmap grids (`2.webp`), and point efficiency
    player_metrics = []
    start_positions_pct = []
    for s in range(4):
        obs_pts = [r["players"][s]["court_m"] for r in records if r["players"][s] is not None and not r["players"][s]["interpolated"]]
        dist_m = int(round(tracks["cumulative_distance_m"][s]))
        if not obs_pts:
            obs_pts = [[2.5 if s in (0, 2) else 7.5, 15.0 if s in (0, 1) else 3.5]]

        arr = np.array(obs_pts)
        d_net = np.abs(arr[:, 1] - 10.0)
        net_pct = int(round(float(np.mean(d_net <= 4.2) * 100.0)))
        deadzone_pct = int(round(float(np.mean((d_net > 4.2) & (d_net < 6.5)) * 100.0)))
        back_pct = max(0, 100 - net_pct - deadzone_pct)

        med_x, med_y = float(np.median(arr[:25, 0])), float(np.median(arr[:25, 1]))
        horiz_x = round(float(np.clip((20.0 - med_y) / 20.0 * 100.0, 12.0, 88.0)), 1)
        horiz_y = round(float(np.clip(med_x / 10.0 * 100.0, 20.0, 80.0)), 1)
        start_positions_pct.append((horiz_x, horiz_y))

        p_shots = [sh for sh in valid_shots if sh["slot"] == s]
        p_total_shots = len(p_shots)
        p_winners = int(slot_winners[s])
        p_errors = int(slot_errors[s])
        p_acc_pct = int(round(max(0, p_total_shots - p_errors) / max(1, p_total_shots) * 100.0)) if p_total_shots > 0 else 100
        shot_counter = Counter(sh["teknik"] for sh in p_shots)

        # Point-based AI Performance Rating (0.0 - 10.0): rewards winners, low unforced errors, team point share, net presence, & workrate
        team_win_share = (pts_a if s in (0, 1) else pts_b) / total_pts
        raw_rating = (
            6.5
            + (team_win_share - 0.5) * 1.4
            + min(1.3, p_winners * 0.24)
            - min(1.0, p_errors * 0.14)
            + min(0.7, net_pct / 55.0)
            - min(0.5, max(0, deadzone_pct - 30) / 45.0)
            + min(0.4, dist_m / 450.0)
        )
        rating = round(float(np.clip(raw_rating, 6.2, 9.5)), 1)

        # Smooth 2D Gaussian KDE grid (48x24) + hotspot peaks for `2.webp`
        kde_grid, spots = build_player_kde_heatmap(obs_pts, slot=s)

        if s in (0, 1):
            norm_x = np.clip(arr[:, 0] / 10.0 * 100.0, 12.0, 88.0)
            norm_y = np.clip(50.0 + (arr[:, 1] - 10.0) / 10.0 * 46.0, 52.0, 93.0)
        else:
            norm_x = np.clip(arr[:, 0] / 10.0 * 100.0, 12.0, 88.0)
            norm_y = np.clip(50.0 + (10.0 - arr[:, 1]) / 10.0 * 46.0, 52.0, 93.0)

        q_bl = float(np.mean((norm_x < 50) & (norm_y >= 72)))
        q_br = float(np.mean((norm_x >= 50) & (norm_y >= 72)))
        q_nl = float(np.mean((norm_x < 50) & (norm_y < 72)))
        q_nr = float(np.mean((norm_x >= 50) & (norm_y < 72)))
        quads = [
            (28, 82, q_bl, "area belakang kiri"),
            (72, 82, q_br, "area belakang kanan"),
            (30, 61, q_nl, "area depan net kiri"),
            (70, 61, q_nr, "area depan net kanan"),
        ]
        quads_sorted = sorted(quads, key=lambda q: q[2], reverse=True)

        player_metrics.append({
            "slot": s,
            "id": PLAYER_SLOTS[s]["id"],
            "name": PLAYER_SLOTS[s]["name"],
            "short_name": PLAYER_SLOTS[s]["short"],
            "team": PLAYER_SLOTS[s]["team"],
            "position": PLAYER_SLOTS[s]["position"],
            "start_x": horiz_x,
            "start_y": horiz_y,
            "distance_m": dist_m,
            "net_pct": net_pct,
            "deadzone_pct": deadzone_pct,
            "back_pct": back_pct,
            "dominant_zone_label": quads_sorted[0][3],
            "dominant_zone_pct": int(round(quads_sorted[0][2] * 100)),
            "total_shots": p_total_shots,
            "winners": p_winners,
            "unforced_errors": p_errors,
            "shot_accuracy_pct": p_acc_pct,
            "rating": rating,
            "top_shots": shot_counter.most_common(6),
            "heatmap_spots": spots,
            "heatmap_grid": kde_grid,
        })

    # ---- Compute all 10 Point-Based Comparison Bars + 4 Rally Totals (`docs/AI_SUM/1.webp`) ----
    pct_won_a = int(round(pts_a / total_pts * 100.0))
    pct_won_b = 100 - pct_won_a

    # Net Control share between Team A and Team B (normalized to 100% like 1.webp: 64% vs 36%)
    raw_net_a = max(1.0, (player_metrics[0]["net_pct"] + player_metrics[1]["net_pct"]) / 2.0)
    raw_net_b = max(1.0, (player_metrics[2]["net_pct"] + player_metrics[3]["net_pct"]) / 2.0)
    net_ctrl_a = int(round(raw_net_a / (raw_net_a + raw_net_b) * 100.0))
    net_ctrl_b = 100 - net_ctrl_a

    shots_team_a = sum(1 for sh in valid_shots if sh["team"] == "A")
    shots_team_b = sum(1 for sh in valid_shots if sh["team"] == "B")
    acc_team_a = int(round(max(0, shots_team_a - errors_a) / max(1, shots_team_a) * 100.0)) if shots_team_a else 100
    acc_team_b = int(round(max(0, shots_team_b - errors_b) / max(1, shots_team_b) * 100.0)) if shots_team_b else 100

    srv_rallies_a = [r for r in valid_rallies if r.get("server_team") == "A"]
    srv_rallies_b = [r for r in valid_rallies if r.get("server_team") == "B"]
    srv_won_a = sum(1 for r in srv_rallies_a if r["winner_team"] == "A")
    srv_won_b = sum(1 for r in srv_rallies_b if r["winner_team"] == "B")
    srv_pct_a = int(round(srv_won_a / len(srv_rallies_a) * 100.0)) if srv_rallies_a else 0
    srv_pct_b = int(round(srv_won_b / len(srv_rallies_b) * 100.0)) if srv_rallies_b else 0
    ret_pct_a = (100 - srv_pct_b) if srv_rallies_b else 0
    ret_pct_b = (100 - srv_pct_a) if srv_rallies_a else 0

    smash_pts_a = [r for r in valid_rallies if r.get("had_smash_a")]
    smash_pts_b = [r for r in valid_rallies if r.get("had_smash_b")]
    smash_conv_a = int(round(sum(1 for r in smash_pts_a if r["winner_team"] == "A") / len(smash_pts_a) * 100.0)) if smash_pts_a else 0
    smash_conv_b = int(round(sum(1 for r in smash_pts_b if r["winner_team"] == "B") / len(smash_pts_b) * 100.0)) if smash_pts_b else 0

    # Per-shot Lob Effectiveness: % of lobs that forced the opponent deep (>= 4.6 m from net) without an immediate smash/overhead counter
    shots_by_rally: dict[int, list[dict]] = {}
    for sh in valid_shots:
        shots_by_rally.setdefault(sh["rally_id"], []).append(sh)
    rally_winner_map = {r["rally_id"]: r["winner_team"] for r in valid_rallies}

    def calc_lob_effectiveness(team: str) -> int:
        total_lobs = 0
        good_lobs = 0
        for rid, rshots in shots_by_rally.items():
            for idx, sh in enumerate(rshots):
                if sh["team"] != team or (sh.get("teknik_guess") or sh.get("teknik")) != "Lob":
                    continue
                total_lobs += 1
                nxt = rshots[idx + 1] if idx + 1 < len(rshots) else None
                if nxt is None:
                    if rally_winner_map.get(rid) == team:
                        good_lobs += 1
                else:
                    nxt_pos = nxt.get("player_court_m") or [5.0, 5.0]
                    nxt_dnet = abs(float(nxt_pos[1]) - 10.0)
                    nxt_tg = nxt.get("teknik_guess") or nxt.get("teknik") or ""
                    if nxt_dnet >= 4.5 and nxt_tg not in {"Smash datar", "Smash x3 / x4", "Víbora"}:
                        good_lobs += 1
        return int(round(good_lobs / total_lobs * 100.0)) if total_lobs else 0

    lob_eff_a = calc_lob_effectiveness("A")
    lob_eff_b = calc_lob_effectiveness("B")

    dist_team_a_m = player_metrics[0]["distance_m"] + player_metrics[1]["distance_m"]
    dist_team_b_m = player_metrics[2]["distance_m"] + player_metrics[3]["distance_m"]

    def fmt_km(meters: int) -> str:
        km = meters / 1000.0
        return f"{km:.1f} km" if meters >= 1000 else f"{km:.2f} km"

    stats_rows = [
        {"key": "points_won", "label": "Points Won", "a": pct_won_a, "b": pct_won_b, "displayA": f"{pct_won_a}%", "displayB": f"{pct_won_b}%", "filterable": True},
        {"key": "net_control", "label": "Net Control", "a": net_ctrl_a, "b": net_ctrl_b, "displayA": f"{net_ctrl_a}%", "displayB": f"{net_ctrl_b}%", "filterable": False},
        {"key": "winners", "label": "Winners", "a": winners_a, "b": winners_b, "displayA": str(winners_a), "displayB": str(winners_b), "filterable": True},
        {"key": "unforced_errors", "label": "Unforced Errors", "a": errors_a, "b": errors_b, "displayA": str(errors_a), "displayB": str(errors_b), "lowerIsBetter": True, "filterable": True},
        {"key": "shot_accuracy", "label": "Shot Accuracy", "a": acc_team_a, "b": acc_team_b, "displayA": f"{acc_team_a}%", "displayB": f"{acc_team_b}%", "filterable": False},
        {"key": "service_points_won", "label": "Service Points Won", "a": srv_pct_a, "b": srv_pct_b, "displayA": f"{srv_pct_a}%", "displayB": f"{srv_pct_b}%", "filterable": True},
        {"key": "return_points_won", "label": "Return Points Won", "a": ret_pct_a, "b": ret_pct_b, "displayA": f"{ret_pct_a}%", "displayB": f"{ret_pct_b}%", "filterable": True},
        {"key": "smash_conversion", "label": "Smash Conversion", "a": smash_conv_a, "b": smash_conv_b, "displayA": f"{smash_conv_a}%", "displayB": f"{smash_conv_b}%", "filterable": True},
        {"key": "lob_effectiveness", "label": "Lob Effectiveness", "a": lob_eff_a, "b": lob_eff_b, "displayA": f"{lob_eff_a}%", "displayB": f"{lob_eff_b}%", "filterable": True},
        {"key": "distance_covered", "label": "Distance Covered", "a": round(dist_team_a_m / 1000.0, 2), "b": round(dist_team_b_m / 1000.0, 2), "displayA": fmt_km(dist_team_a_m), "displayB": fmt_km(dist_team_b_m), "filterable": False},
    ]

    video_dur_sec = float(tracks.get("video_duration_sec") or (records[-1]["sec"] if records else 595.0))
    longest_rally_shots = max((r["shot_count"] for r in valid_rallies), default=0)
    avg_rally_shots = round(sum(r["shot_count"] for r in valid_rallies) / max(1, len(valid_rallies)), 1)
    total_valid_shots = len(valid_shots)
    points_played = len(valid_rallies)

    summary_totals = {
        "durationLabel": fmt_duration_human(video_dur_sec),
        "longestRallyShots": longest_rally_shots,
        "avgRallyShots": avg_rally_shots,
        "totalShots": total_valid_shots,
        "pointsPlayed": points_played,
        "pointsA": pts_a,
        "pointsB": pts_b,
        "scoreMode": score_mode,
        "scoreSource": score_source,
        "overlayStatus": overlay_info.get("reason", "unknown"),
    }

    # Build Dual Heatmap payload (`docs/AI_SUM/2.webp`) grouped by Team A & Team B (left partner, right partner)
    def build_team_heatmap_entries(slots: tuple[int, int]) -> list[dict]:
        entries = [player_metrics[idx] for idx in slots]
        entries.sort(key=lambda x: 0 if x["position"] == "kiri" else 1)
        return [
            {
                "id": pm["id"],
                "name": pm["name"],
                "shortName": pm["short_name"],
                "team": pm["team"],
                "position": pm["position"],
                "grid": pm["heatmap_grid"],
                "spots": pm["heatmap_spots"],
                "netPct": pm["net_pct"],
                "distanceM": pm["distance_m"],
                "winners": pm["winners"],
                "unforcedErrors": pm["unforced_errors"],
            }
            for pm in entries
        ]

    team_heatmaps = {
        "A": build_team_heatmap_entries((0, 1)),
        "B": build_team_heatmap_entries((2, 3)),
    }

    # Build Point-Based Clickable Moments (`AiMatchMoment[]`) with running score & multi-bar filter tags!
    top_long_ids = {
        r["rally_id"]
        for r in sorted(valid_rallies, key=lambda x: x["shot_count"], reverse=True)[:4]
        if r["shot_count"] >= 6
    }

    moments = []
    run_a, run_b = 0, 0
    for pt_idx, r in enumerate(valid_rallies, start=1):
        w_team = r["winner_team"]
        if w_team == "A":
            run_a += 1
        else:
            run_b += 1
        running_score = f"{run_a}–{run_b}"
        s_sec = max(0, int(round(r["start_sec"] - 1.0)))
        outcome_type = r.get("outcome_type", "unforced_error")
        dec_slot = int(r.get("decisive_slot") if r.get("decisive_slot") is not None else r["last_shot_slot"])
        dec_player = PLAYER_SLOTS[dec_slot]["short"]
        srv_team = r.get("server_team", "A")
        smash_won = (w_team == "A" and r.get("had_smash_a")) or (w_team == "B" and r.get("had_smash_b"))
        lob_ok = (r.get("had_lob_a") and r.get("effective_lob_a")) or (r.get("had_lob_b") and r.get("effective_lob_b"))
        is_long = r["rally_id"] in top_long_ids

        tags = ["points_won"]
        if outcome_type == "winner":
            tags.append("winners")
        else:
            tags.append("unforced_errors")
        if w_team == srv_team:
            tags.append("service_points_won")
        else:
            tags.append("return_points_won")
        if smash_won:
            tags.append("smash_conversion")
        if lob_ok:
            tags.append("lob_effectiveness")
        if is_long:
            tags.append("longest_rally")

        if smash_won and outcome_type == "winner":
            lbl = f"Poin {running_score} · Smash Winner"
            who = dec_player
            primary_key = "smash_conversion"
            prio = 96 + r["shot_count"]
        elif outcome_type == "winner":
            lbl = f"Poin {running_score} · Winner"
            who = dec_player
            primary_key = "winners"
            prio = 88 + r["shot_count"]
        elif is_long:
            lbl = f"Poin {running_score} · Rally {r['shot_count']} shots"
            who = f"Tim {w_team} menang · Error {dec_player}"
            primary_key = "longest_rally"
            prio = 92 + r["shot_count"]
        else:
            lbl = f"Poin {running_score} · Unforced Error"
            who = f"Poin Tim {w_team} · Error {dec_player}"
            primary_key = "unforced_errors"
            prio = 60 + r["shot_count"]

        if pt_idx == len(valid_rallies):
            lbl = f"Match Point {running_score} · {'Winner' if outcome_type == 'winner' else 'Point Tim ' + w_team}"
            prio = 110

        moments.append({
            "id": f"pt-{pt_idx:02d}",
            "pointNumber": pt_idx,
            "scoreAfter": running_score,
            "time": fmt_mmss(s_sec),
            "startSec": s_sec,
            "label": lbl,
            "who": who,
            "team": w_team,
            "outcomeType": outcome_type,
            "shotCount": r["shot_count"],
            "statKey": primary_key,
            "statKeys": tags,
            "decisiveSlot": dec_slot,
            "key": outcome_type == "winner" or is_long or pt_idx == len(valid_rallies),
            "_priority": prio,
        })

    # Keep top 10 highest-impact points as default `key=True` ("Momen penting"), sorted chronologically
    key_candidates = sorted([m for m in moments if m["key"]], key=lambda x: x["_priority"], reverse=True)
    if len(key_candidates) < 6:
        key_candidates = sorted(moments, key=lambda x: x["_priority"], reverse=True)
    keep_key_ids = {m["id"] for m in key_candidates[:10]}
    for m in moments:
        m["key"] = m["id"] in keep_key_ids
        m.pop("_priority", None)

    extract_thumbnails([m for m in moments if m["key"]] + [m for m in moments if not m["key"]][:4])
    thumb_files = sorted(THUMBS_DIR.glob("clip_*.jpg"))

    # Call Gemini API for Point-Based AI Performance Analysis
    gemini_data, gemini_meta = generate_gemini_analysis(
        player_metrics=player_metrics,
        team_stats=stats_rows,
        master_skills=master["skills"],
        sample_thumb_paths=thumb_files,
    )
    print("Gemini analysis status:", gemini_meta)

    insight_by_slot = {p["slot_index"]: p for p in gemini_data["players"]}

    sorted_slots_by_rating = [
        pm["slot"] for pm in sorted(player_metrics, key=lambda x: x["rating"], reverse=True)
    ]

    # Build `AiSessionPlayer[]` for `RecordingTab` ("Temukan dirimu")
    session_players = []
    for pm in player_metrics:
        s = pm["slot"]
        g_ins = insight_by_slot.get(s, {})
        p_moms = [
            {"time": m["time"], "label": m["label"]}
            for m in moments
            if m.get("decisiveSlot") == s and m.get("outcomeType") == "winner"
        ]
        if len(p_moms) < 3:
            team_moms = [
                {"time": m["time"], "label": m["label"]}
                for m in moments
                if m["team"] == pm["team"] and {"time": m["time"], "label": m["label"]} not in p_moms
            ]
            p_moms.extend(team_moms)
        for m in moments:
            m.pop("decisiveSlot", None)

        session_players.append({
            "id": pm["id"],
            "name": pm["name"],
            "team": pm["team"],
            "position": pm["position"],
            "x": pm["start_x"],
            "y": pm["start_y"],
            "rating": pm["rating"],
            "tag": g_ins.get("playstyle_tag", "Pengatur serangan"),
            "shots": pm["total_shots"],
            "winners": pm["winners"],
            "unforcedErrors": pm["unforced_errors"],
            "shotAccuracyPct": pm["shot_accuracy_pct"],
            "distanceM": pm["distance_m"],
            "moments": p_moms[:3],
            "totalClips": max(len(p_moms), 3),
        })

    # Clean any leftover internal fields on moments
    for m in moments:
        m.pop("decisiveSlot", None)

    featured_slot = 0  # Pemain A1 (#5 Abu) as featured claimed player in preview
    fpm = player_metrics[featured_slot]
    fg_ins = insight_by_slot.get(featured_slot, {})
    featured_rank = sorted_slots_by_rating.index(featured_slot) + 1
    f_team_pts_pct = pct_won_a if fpm["team"] == "A" else pct_won_b
    f_team_srv_pct = srv_pct_a if fpm["team"] == "A" else srv_pct_b

    ai_session = {
        "matches": [
            {
                "id": META["match_id"],
                "label": "M1",
                "score": score_label,
                "players": session_players,
                "compare": [
                    {"label": "Points Won (%)", "a": pct_won_a, "b": pct_won_b},
                    {"label": "Winners", "a": winners_a, "b": winners_b},
                    {"label": "Unforced Errors", "a": errors_a, "b": errors_b},
                    {"label": "Net Control (%)", "a": net_ctrl_a, "b": net_ctrl_b},
                ],
                "href": META["href_match"],
            }
        ],
        "pricePerPlayer": 25000,
        "pricePerSession": 75000,
    }

    ai_match = {
        "id": META["match_id"],
        "label": META["match_label"],
        "event": {
            "title": META["event_title"],
            "date": META["date"],
            "href": META["href_event"],
        },
        "venue": ", ".join(x for x in (META["venue"], META["court"]) if x),
        "timeRange": META["time_range"],
        "teamA": [PLAYER_SLOTS[0]["name"], PLAYER_SLOTS[1]["name"]],
        "teamB": [PLAYER_SLOTS[2]["name"], PLAYER_SLOTS[3]["name"]],
        "sets": score_sets,
        "videoUrl": META["video_url"],
        "video2dUrl": META["video2d_url"],
        "stats": stats_rows,
        "summaryTotals": summary_totals,
        "teamHeatmaps": team_heatmaps,
        "moments": moments,
        "me": {
            "rating": fpm["rating"],
            "tag": fg_ins.get("playstyle_tag", "Pengatur serangan"),
            "sessionRank": featured_rank,
            "distanceM": fpm["distance_m"],
            "netPct": fpm["net_pct"],
            "winners": fpm["winners"],
            "unforcedErrors": fpm["unforced_errors"],
            "shotAccuracyPct": fpm["shot_accuracy_pct"],
            "note": fg_ins.get("coach_note", ""),
            "noteByCoach": False,
        },
        "highlightUrl": META["video_url"],
    }

    point_efficiency = [
        {"label": "Points Won", "value": f"{f_team_pts_pct}%", "pct": f_team_pts_pct},
        {"label": "Winners", "value": str(fpm["winners"]), "pct": min(100, int(round(fpm["winners"] / max(1, points_played * 0.35) * 100)))},
        {"label": "Unforced Errors", "value": str(fpm["unforced_errors"]), "pct": min(100, int(round(fpm["unforced_errors"] / max(1, points_played * 0.35) * 100)))},
        {"label": "Shot Accuracy", "value": f"{fpm['shot_accuracy_pct']}%", "pct": fpm["shot_accuracy_pct"]},
        {"label": "Service Points Won", "value": f"{f_team_srv_pct}%", "pct": f_team_srv_pct},
        {"label": "Net Control", "value": f"{fpm['net_pct']}%", "pct": fpm["net_pct"]},
    ]

    ai_player_stats = {
        "matchCount": 1,
        "form": [
            {
                "matchId": META["match_id"],
                "date": META["date"],
                "rating": fpm["rating"],
                "href": META["href_match"],
            }
        ],
        "shotsOverMatches": 1,
        "shots": [
            {"label": item["label"], "count": item["pct"], "displayValue": item["value"]}
            for item in point_efficiency
        ],
        "pointEfficiency": point_efficiency,
        "area": {
            "spots": fpm["heatmap_spots"],
            "grid": fpm["heatmap_grid"],
            "playerName": fpm["short_name"],
            "insights": [
                {"value": f"{fpm['dominant_zone_pct']}%", "text": f"aktivitas di {fpm['dominant_zone_label']}"},
                {"value": f"{fpm['net_pct']}%", "text": f"kontrol area depan net (deadzone {fpm['deadzone_pct']}%)"},
                {"value": f"{fpm['distance_m']} m", "text": f"jarak tempuh di 1 match ({summary_totals['durationLabel']})"},
            ],
        },
        "clips": [
            {
                "id": m["id"],
                "title": m["label"],
                "date": META["date"],
                "matchLabel": f"M1 · {m['time']}",
                "thumbnailUrl": m.get("thumbnailUrl"),
                "href": META["href_match"],
            }
            for m in [x for x in moments if x.get("thumbnailUrl")][:3]
        ],
        "totalClips": len(moments),
        "clipsHref": META["href_match"],
    }

    ai_hub = {
        "live": [],
        "sessions": [
            {
                "id": META["session_id"],
                "date": META["date"],
                "kind": META["kind"],
                "title": META["session_title"],
                "venue": META["venue"],
                "meta": " · ".join(x for x in (META["court"], f"1 match · {points_played} points ({summary_totals['durationLabel']})") if x),
                "scores": [score_label],
                "ready": True,
                "href": META["href_event"],
            }
        ],
        "clips": [
            {
                "id": m["id"],
                "title": m["label"],
                "meta": f"{m['who']} · {m['time']}",
                "thumbnailUrl": m.get("thumbnailUrl"),
                "href": META["href_match"],
            }
            for m in [x for x in moments if x.get("thumbnailUrl")][:8]
        ],
    }

    ai_my_matches = [
        {
            "id": META["match_id"],
            "rating": fpm["rating"],
            "vs": f"vs {PLAYER_SLOTS[2]['short']} / {PLAYER_SLOTS[3]['short']}",
            "date": META["date"],
            "href": META["href_match"],
        }
    ]

    full_shot_distribution = Counter(sh["teknik"] for sh in valid_shots)

    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sourceVideo": META["source_video"],
        "score": {
            "label": score_label,
            "mode": score_mode,
            "source": score_source,
            "overlayScoreboard": overlay_info,
            "points": {"a": pts_a, "b": pts_b, "played": points_played},
            "winners": {"a": winners_a, "b": winners_b},
            "unforcedErrors": {"a": errors_a, "b": errors_b},
        },
        "shotCount": total_valid_shots,
        "rallyCount": points_played,
        "quality": {
            "ballDetectionRate": round(ball_rate, 3),
            "ballReliable": ball_reliable,
            "implausibleRallies": implausible,
            "shotDetector": shot_detector,
            "inferredShots": inferred_shots,
            "overlayScoreboard": overlay_info,
            "warnings": quality_warnings,
        },
        "masterTeknikSource": {
            "db": master["sourceDb"],
            "readOnlyVerified": True,
            "totalActiveSkills": master["counts"]["totalActiveSkills"],
            "shotDistributionByMasterTeknik": dict(full_shot_distribution.most_common()),
        },
        "geminiAnalysis": {
            "meta": gemini_meta,
            "tacticalSummary": gemini_data["match_summary_id"],
            "playerInsights": gemini_data["players"],
        },
        "benchmarks": {
            "cvModels": bench.get("submodels_cpu_benchmark", {}),
            "pipelineTotals": bench.get("pipeline_totals", {}),
            "fullMatchExecution": bench.get("full_match_execution", {}),
            "imuReferenceDataset": imu_bench.get("stratified_70_30_benchmark", {}),
        },
        "uiContract": {
            "session": ai_session,
            "match": ai_match,
            "playerStats": ai_player_stats,
            "hub": ai_hub,
            "myMatches": ai_my_matches,
        },
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote complete UI contract & PoC analytics -> {OUT_JSON}")
    print("Master Teknik shot breakdown:", dict(full_shot_distribution.most_common()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", help="Job folder (poc-ai/jobs/<id>); omit to rerun the original PoC analysis")
    args = parser.parse_args()
    main(args.job)
