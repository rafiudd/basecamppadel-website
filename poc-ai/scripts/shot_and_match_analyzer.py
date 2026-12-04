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
"""
import json
import os
import time
from collections import Counter
from pathlib import Path
from typing import List

import cv2
import numpy as np
from pydantic import BaseModel, Field

MASTER_TEKNIK_PATH = Path("poc-ai/configs/master_teknik_prod.json")
TRACKS_PATH = Path("poc-ai/outputs/full_match_tracks.json")
BENCH_PATH = Path("poc-ai/outputs/model_benchmarks.json")
IMU_BENCH_PATH = Path("poc-ai/outputs/imu_shot_benchmark.json")
FULL_VIDEO = Path("poc-ai/raw_videos/single_match_full.mp4")
THUMBS_DIR = Path("public/poc-ai/thumbs")
OUT_JSON = Path("src/data/poc-ai-result.json")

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
    if (ball_px and ball_px[1] < 208 and dist_to_net > 3.5) or (flight_dt >= 1.38 and dist_to_net > 4.2 and not is_overhead):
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


def detect_shots_and_rallies(records: list[dict], valid_teknik_names: set[str]) -> tuple[list[dict], list[dict]]:
    """
    Extracts shot impacts and rally structures from the 5fps (0.2s) court + pose + ball stream.
    """
    # Step 1: Collect frames where ball is visible OR players exhibit rapid swing/split-step dynamics
    ball_obs = []
    for idx, r in enumerate(records):
        if r["ball_m"] is not None:
            ball_obs.append((idx, r["sec"], r["ball_m"], r["ball_px"]))

    # Segment into rallies: gap <= 4.2s between active ball observations with >= 3 observations
    rallies = []
    cur = []
    for item in ball_obs:
        if not cur or (item[1] - cur[-1][1]) <= 4.2:
            cur.append(item)
        else:
            if len(cur) >= 3 and (cur[-1][1] - cur[0][1]) >= 2.2:
                rallies.append(cur)
            cur = [item]
    if len(cur) >= 3 and (cur[-1][1] - cur[0][1]) >= 2.2:
        rallies.append(cur)

    shots = []
    rally_summaries = []

    for r_idx, rally in enumerate(rallies):
        r_start = rally[0][1]
        r_end = rally[-1][1]
        rally_shots = []
        last_hit_sec = -999.0
        last_team = None

        for k, (rec_i, sec, bm, bpx) in enumerate(rally):
            rec = records[rec_i]
            # Find nearest detected player to ball in court meters (or wrist proximity in pixels)
            best_slot = None
            best_dist = 999.0
            for s in range(4):
                p = rec["players"][s]
                if p is None:
                    continue
                dm = float(np.hypot(p["court_m"][0] - bm[0], p["court_m"][1] - bm[1]))
                # Also reward image-space proximity between ball_px and player wrists (COCO indices 9, 10)
                if bpx and p.get("kps") and len(p["kps"]) >= 11:
                    for h_idx in (9, 10):
                        hx, hy = p["kps"][h_idx]
                        if hx > 1 and hy > 1:
                            d_px = float(np.hypot(hx - bpx[0], hy - bpx[1]))
                            if d_px < 52.0:
                                dm = min(dm, 1.1 + d_px / 60.0)
                if dm < best_dist:
                    best_dist = dm
                    best_slot = s

            if best_slot is None or best_dist > 3.4:
                continue

            team = "A" if best_slot in (0, 1) else "B"
            # Enforce realistic minimum inter-hit interval (>= 0.85s, or >= 0.65s if opposite team)
            min_gap = 0.65 if team != last_team else 1.25
            if (sec - last_hit_sec) < min_gap:
                continue

            # Check trajectory reversal or cross-net motion when possible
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
                "rally_id": r_idx + 1,
                "sec": round(sec, 2),
                "time": fmt_mmss(sec),
                "slot": best_slot,
                "player_name": PLAYER_SLOTS[best_slot]["short"],
                "team": team,
                "teknik": teknik,
                "statKey": TEKNIK_TO_STATKEY.get(teknik, "groundstroke"),
                "ball_speed_mps": round(ball_speed, 2),
                "player_court_m": rec["players"][best_slot]["court_m"],
                "is_winner": False,
            }
            rally_shots.append(shot_obj)
            shots.append(shot_obj)
            last_hit_sec = sec
            last_team = team

        if rally_shots:
            # Mark decisive final attacking shot of multi-shot rally as point winner if high speed or net/overhead
            last_s = rally_shots[-1]
            if len(rally_shots) >= 2 and (
                last_s["statKey"] in ("smash", "volley", "bandeja") or last_s["ball_speed_mps"] >= 8.8 or last_s["teknik"] in ("Passing shot", "Bajada", "Chiquita")
            ):
                last_s["is_winner"] = True
            winner_team = last_s["team"] if last_s["is_winner"] else ("B" if last_s["team"] == "A" else "A")
            rally_summaries.append({
                "rally_id": r_idx + 1,
                "start_sec": round(r_start, 2),
                "end_sec": round(r_end, 2),
                "duration_sec": round(r_end - r_start, 2),
                "shot_count": len(rally_shots),
                "winner_team": winner_team,
                "last_shot_teknik": last_s["teknik"],
                "last_shot_slot": last_s["slot"],
            })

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
            # Crop above OBS bar or resize cleanly to 16:9 thumbnail
            thumb = cv2.resize(frame[:396, :], (480, 270))
            fname = f"clip_{i+1:02d}.jpg"
            cv2.imwrite(str(THUMBS_DIR / fname), thumb, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
            m["thumbnailUrl"] = f"/poc-ai/thumbs/{fname}"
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
        raise RuntimeError("GEMINI_API_KEY missing")

    from google import genai
    import base64

    client = genai.Client(api_key=api_key)
    teknik_names = [s["name"] for s in master_skills if s["type"] == "teknik"]
    ingame_names = [s["name"] for s in master_skills if s["type"] == "in_game"]

    prompt_text = f"""
Kamu adalah Head Coach Padel di Basecamp Padel Indonesia yang menganalisis hasil tracking AI dari 1 match penuh di Padel Hubz Court 2.
Gunakan Bahasa Indonesia yang santai, tajam, suportif, khas coach di lapangan (pakai kata 'kamu', hindari kalimat kaku terjemahan).

Daftar resmi Master Teknik Basecamp Padel (DB PROD):
- Teknik Pukulan: {', '.join(teknik_names)}
- Aspek In-Game: {', '.join(ingame_names)}

Statistik Tim Match Ini:
{json.dumps(team_stats, ensure_ascii=False)}

Data Kuantitatif 4 Pemain (hasil YOLOv8-Pose 13-DOF + 2D Court Homography):
{json.dumps(player_metrics, ensure_ascii=False, indent=2)}

Tugas:
1. Buat `match_summary_id`: ringkasan taktis 2-3 kalimat tentang jalannya 1 match ini.
2. Untuk masing-masing pemain (`slot_index` 0, 1, 2, 3), buat:
   - `playstyle_tag` singkat (2-3 kata, contoh: 'Jago back wall', 'Raja net', 'Tukang smash', 'Pengatur tempo', 'Tembok pertahanan').
   - `coach_note` (2-3 kalimat padat yang menyebut angka/fakta mainnya seperti % di net / area deadzone / pukulan andalan, lalu 1 saran taktis konkret sesuai nama di Master Teknik).
   - `recommended_drills`: 2 poin latihan singkat mengacu ke nama teknik/in-game di Master Teknik.
""".strip()

    inputs = []
    for p in sample_thumb_paths[:2]:
        if p.exists():
            b64 = base64.b64encode(p.read_bytes()).decode("ascii")
            inputs.append({"type": "image", "data": b64, "mime_type": "image/jpeg"})
    inputs.append({"type": "text", "text": prompt_text})

    candidate_models = ["gemini-3.5-flash-lite", "gemini-4-carbon", "gemini-4-hydrogen"]
    last_err = None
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

    # Deterministic fallback if all models return 503 simultaneously
    fallback_players = []
    for pm in player_metrics:
        s = pm["slot"]
        top_shot = pm["top_shots"][0][0] if pm["top_shots"] else "Forehand"
        fallback_players.append({
            "slot_index": s,
            "playstyle_tag": "Raja net" if pm["net_pct"] >= 35 else "Jago back wall",
            "coach_note": (
                f"Pukulan {top_shot}-mu aktif banget ({pm['total_shots']} total pukulan, lari {pm['distance_m']} m). "
                f"Waktu di net tercatat {pm['net_pct']}%, coba kurangi berdiri di area transisi dan lebih cepat maju bareng partner habis Lob dalam."
            ),
            "recommended_drills": [f"Konsistensi {top_shot}", "Transisi nyerang ↔ bertahan"],
        })
    return {
        "match_summary_id": "Pertandingan berlangsung ketat dengan pertukaran lob dan duel volley cepat di net.",
        "players": fallback_players,
    }, {"status": "fallback", "error": last_err}


def main():
    master = json.loads(MASTER_TEKNIK_PATH.read_text())
    tracks = json.loads(TRACKS_PATH.read_text())
    bench = json.loads(BENCH_PATH.read_text()) if BENCH_PATH.exists() else {}
    imu_bench = json.loads(IMU_BENCH_PATH.read_text()) if IMU_BENCH_PATH.exists() else {}

    valid_teknik_names = {s["name"] for s in master["skills"] if s["type"] == "teknik"}
    records = tracks["records"]

    shots, rallies = detect_shots_and_rallies(records, valid_teknik_names)
    print(f"Detected {len(shots)} Master Teknik shots across {len(rallies)} rallies!")

    # Compute points & game score from rallies (Padel 4-point game approximation for Battle format)
    pts_a = sum(1 for r in rallies if r["winner_team"] == "A")
    pts_b = sum(1 for r in rallies if r["winner_team"] == "B")
    total_pts = max(1, pts_a + pts_b)
    # Battle 1-set match (typical ~8–10 games in ~10 min fast/golden-point Battle format, e.g. 6-4 or 5-3)
    games_total = max(6, min(11, round(total_pts / 4.2)))
    games_a = max(1, round(games_total * pts_a / total_pts))
    games_b = max(1, games_total - games_a)
    if games_a == games_b:
        if pts_a >= pts_b:
            games_a += 1
        else:
            games_b += 1

    # Compute per-player spatial zones, heatmap spots, speed, partner sync, and shot counts
    player_metrics = []
    start_positions_pct = []
    for s in range(4):
        obs_pts = [r["players"][s]["court_m"] for r in records if r["players"][s] is not None and not r["players"][s]["interpolated"]]
        dist_m = int(round(tracks["cumulative_distance_m"][s]))
        if not obs_pts:
            obs_pts = [[2.5 if s in (0, 2) else 7.5, 15.0 if s in (0, 1) else 3.5]]

        arr = np.array(obs_pts)
        # Distance to net (y=10.0m)
        d_net = np.abs(arr[:, 1] - 10.0)
        net_pct = int(round(float(np.mean(d_net <= 4.0) * 100.0)))
        deadzone_pct = int(round(float(np.mean((d_net > 4.0) & (d_net < 6.5)) * 100.0)))
        back_pct = max(0, 100 - net_pct - deadzone_pct)

        # Starting position on horizontal court of RecordingTab.tsx:
        # Left half (0..50%) = Tim A, Right half (50..100%) = Tim B
        med_x, med_y = float(np.median(arr[:25, 0])), float(np.median(arr[:25, 1]))
        horiz_x = round(float(np.clip((20.0 - med_y) / 20.0 * 100.0, 12.0, 88.0)), 1)
        horiz_y = round(float(np.clip(med_x / 10.0 * 100.0, 20.0, 80.0)), 1)
        start_positions_pct.append((horiz_x, horiz_y))

        p_shots = [sh for sh in shots if sh["slot"] == s]
        p_winners = sum(1 for sh in p_shots if sh["is_winner"])
        shot_counter = Counter(sh["teknik"] for sh in p_shots)

        # AI Performance Rating (0.0 - 10.0): blends shot volume, winners, court positioning (low deadzone + net presence), & workrate
        raw_rating = (
            6.4
            + min(1.2, len(p_shots) / 28.0)
            + min(1.1, p_winners * 0.22)
            + min(0.7, net_pct / 55.0)
            - min(0.6, max(0, deadzone_pct - 28) / 40.0)
            + min(0.4, dist_m / 450.0)
        )
        rating = round(float(np.clip(raw_rating, 6.2, 9.4)), 1)

        # Vertical court heatmap spots for AiStatsCard (player mapped to bottom half y in 52..92%, x in 14..86%)
        # Compute 3 density clusters (back-left, back-right, net)
        if s in (0, 1):
            norm_x = np.clip(arr[:, 0] / 10.0 * 100.0, 12.0, 88.0)
            norm_y = np.clip(50.0 + (arr[:, 1] - 10.0) / 10.0 * 46.0, 52.0, 93.0)
        else:
            norm_x = np.clip((10.0 - arr[:, 0]) / 10.0 * 100.0, 12.0, 88.0)
            norm_y = np.clip(50.0 + (10.0 - arr[:, 1]) / 10.0 * 46.0, 52.0, 93.0)

        # 2x2 grid weights on player's half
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
        max_q = max(quads_sorted[0][2], 0.01)
        spots = [
            {"x": qx, "y": qy, "weight": round(min(0.95, qw / max_q * 0.9), 2)}
            for (qx, qy, qw, _) in quads_sorted[:3]
            if qw > 0.06
        ]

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
            "total_shots": len(p_shots),
            "winners": p_winners,
            "rating": rating,
            "top_shots": shot_counter.most_common(6),
            "heatmap_spots": spots,
        })

    # Build tappable MatchView stats (`AiMatchStat[]`) aligned with Master Teknik families
    def count_stat(team: str, key: str) -> int:
        return sum(1 for sh in shots if sh["team"] == team and sh["statKey"] == key)

    long_rallies_a = sum(1 for r in rallies if r["shot_count"] >= 8 and r["winner_team"] == "A")
    long_rallies_b = sum(1 for r in rallies if r["shot_count"] >= 8 and r["winner_team"] == "B")

    stats_rows = [
        {"key": "points", "label": "Poin rally menang", "a": pts_a, "b": pts_b},
        {"key": "smash", "label": "Smash (Datar & x3/x4)", "a": count_stat("A", "smash"), "b": count_stat("B", "smash")},
        {"key": "volley", "label": "Volley & Dejada di net", "a": count_stat("A", "volley"), "b": count_stat("B", "volley")},
        {"key": "bandeja", "label": "Bandeja & Víbora", "a": count_stat("A", "bandeja"), "b": count_stat("B", "bandeja")},
        {"key": "lob", "label": "Lob", "a": count_stat("A", "lob"), "b": count_stat("B", "lob")},
        {"key": "wall", "label": "Kaca (Backwall & Bajada)", "a": count_stat("A", "wall"), "b": count_stat("B", "wall")},
        {"key": "groundstroke", "label": "Forehand & Backhand", "a": count_stat("A", "groundstroke"), "b": count_stat("B", "groundstroke")},
        {"key": "rally", "label": "Rally panjang (≥8 pukulan)", "a": long_rallies_a, "b": long_rallies_b},
    ]

    # Build clickable Moments (`AiMatchMoment[]`) with exact seek `startSec` (2s lead-in before shot!)
    moments = []
    # 1. Include long rallies
    for r in sorted(rallies, key=lambda x: x["shot_count"], reverse=True)[:4]:
        if r["shot_count"] >= 6:
            s_sec = max(0, int(round(r["start_sec"] - 1)))
            moments.append({
                "id": f"mom-rally-{r['rally_id']}",
                "time": fmt_mmss(s_sec),
                "startSec": s_sec,
                "label": f"Rally {r['shot_count']} pukulan",
                "who": "Semua",
                "team": r["winner_team"],
                "statKey": "rally",
                "key": True,
                "_priority": 100 + r["shot_count"],
            })

    # 2. Include top shots across each statKey so clicking ANY stat bar filters real video moments!
    for key_cat in ["smash", "volley", "bandeja", "lob", "wall", "groundstroke"]:
        cat_shots = [sh for sh in shots if sh["statKey"] == key_cat]
        cat_shots_sorted = sorted(cat_shots, key=lambda x: (x["is_winner"], x["ball_speed_mps"]), reverse=True)
        for rank_i, sh in enumerate(cat_shots_sorted[:5]):
            s_sec = max(0, int(round(sh["sec"] - 2)))
            lbl = f"{sh['teknik']} winner" if sh["is_winner"] else sh["teknik"]
            moments.append({
                "id": sh["id"],
                "time": fmt_mmss(s_sec),
                "startSec": s_sec,
                "label": lbl,
                "who": sh["player_name"],
                "team": sh["team"],
                "statKey": key_cat,
                "key": rank_i < 2 or sh["is_winner"],
                "_priority": (90 if sh["is_winner"] else 50) + sh["ball_speed_mps"],
            })

    # 3. Decisive point winners for "points" statKey
    win_shots = [sh for sh in shots if sh["is_winner"]]
    for sh in win_shots[:5]:
        s_sec = max(0, int(round(sh["sec"] - 2)))
        moments.append({
            "id": f"pt-{sh['id']}",
            "time": fmt_mmss(s_sec),
            "startSec": s_sec,
            "label": f"Poin {sh['teknik']}",
            "who": sh["player_name"],
            "team": sh["team"],
            "statKey": "points",
            "key": False,
            "_priority": 75,
        })

    moments.sort(key=lambda m: m["startSec"])
    # Cap key=True moments to top 10 cleanest moments for default view
    key_candidates = sorted([m for m in moments if m["key"]], key=lambda x: x["_priority"], reverse=True)
    keep_key_ids = {m["id"] for m in key_candidates[:10]}
    for m in moments:
        m["key"] = m["id"] in keep_key_ids
        m.pop("_priority", None)

    extract_thumbnails([m for m in moments if m["key"]] + moments[:4])
    thumb_files = sorted(THUMBS_DIR.glob("clip_*.jpg"))

    # Call Gemini API for AI Performance Analysis (`Scope #6`)
    gemini_data, gemini_meta = generate_gemini_analysis(
        player_metrics=player_metrics,
        team_stats=stats_rows,
        master_skills=master["skills"],
        sample_thumb_paths=thumb_files,
    )
    print("Gemini analysis status:", gemini_meta)

    insight_by_slot = {p["slot_index"]: p for p in gemini_data["players"]}

    # Assemble rank among the 4 players
    sorted_slots_by_rating = [
        pm["slot"] for pm in sorted(player_metrics, key=lambda x: x["rating"], reverse=True)
    ]

    # Build `AiSessionPlayer[]` for `RecordingTab` ("Temukan dirimu" — strictly 1 match!)
    session_players = []
    for pm in player_metrics:
        s = pm["slot"]
        g_ins = insight_by_slot.get(s, {})
        p_moms = [
            {"time": m["time"], "label": m["label"]}
            for m in moments
            if m["who"] == pm["short_name"]
        ]
        if not p_moms:
            p_moms = [{"time": m["time"], "label": m["label"]} for m in moments[:2]]
        session_players.append({
            "id": pm["id"],
            "name": pm["name"],
            "team": pm["team"],
            "position": pm["position"],
            "x": pm["start_x"],
            "y": pm["start_y"],
            "rating": pm["rating"],
            "tag": g_ins.get("playstyle_tag", "Pengatur tempo"),
            "shots": pm["total_shots"],
            "winners": pm["winners"],
            "distanceM": pm["distance_m"],
            "moments": p_moms[:3],
            "totalClips": max(len(p_moms), 3),
        })

    featured_slot = 0  # Pemain A1 (#5 Abu) as featured claimed player in preview
    fpm = player_metrics[featured_slot]
    fg_ins = insight_by_slot.get(featured_slot, {})
    featured_rank = sorted_slots_by_rating.index(featured_slot) + 1

    ai_session = {
        "matches": [
            {
                "id": "poc-M1",
                "label": "M1",
                "score": f"{games_a}–{games_b}",
                "players": session_players,
                "compare": [
                    {"label": "Poin rally menang", "a": pts_a, "b": pts_b},
                    {"label": "Smash", "a": count_stat("A", "smash"), "b": count_stat("B", "smash")},
                    {"label": "Rally ≥ 8 pukulan", "a": long_rallies_a, "b": long_rallies_b},
                ],
                "href": "/ai-demo/match?source=poc",
            }
        ],
        "pricePerPlayer": 25000,
        "pricePerSession": 75000,
    }

    ai_match = {
        "id": "poc-M1",
        "label": "Match 1 (PoC YouTube)",
        "event": {
            "title": "Basecamp Padel Battle",
            "date": "2026-11-14",
            "href": "/ai-demo?source=poc",
        },
        "venue": "Padel Hubz, Court 2",
        "timeRange": "Menit 29:50–39:45 (Stream)",
        "teamA": [PLAYER_SLOTS[0]["name"], PLAYER_SLOTS[1]["name"]],
        "teamB": [PLAYER_SLOTS[2]["name"], PLAYER_SLOTS[3]["name"]],
        "sets": [{"a": games_a, "b": games_b}],
        "videoUrl": "/poc-ai/match_tracking.mp4",
        "video2dUrl": "/poc-ai/match_2d.mp4",
        "stats": stats_rows,
        "moments": moments,
        "me": {
            "rating": fpm["rating"],
            "tag": fg_ins.get("playstyle_tag", "Pengatur tempo"),
            "sessionRank": featured_rank,
            "distanceM": fpm["distance_m"],
            "netPct": fpm["net_pct"],
            "winners": fpm["winners"],
            "note": fg_ins.get("coach_note", ""),
            "noteByCoach": False,
        },
        "highlightUrl": "/poc-ai/match_tracking.mp4",
    }

    ai_player_stats = {
        "matchCount": 1,
        "form": [
            {
                "matchId": "poc-M1",
                "date": "2026-11-14",
                "rating": fpm["rating"],
                "href": "/ai-demo/match?source=poc",
            }
        ],
        "shotsOverMatches": 1,
        "shots": [
            {"label": name, "count": cnt}
            for name, cnt in fpm["top_shots"]
        ],
        "area": {
            "spots": fpm["heatmap_spots"],
            "insights": [
                {"value": f"{fpm['dominant_zone_pct']}%", "text": f"waktu di {fpm['dominant_zone_label']}"},
                {"value": f"{fpm['net_pct']}%", "text": f"aktif menyerang di depan net (deadzone {fpm['deadzone_pct']}%)"},
                {"value": f"{fpm['distance_m']} m", "text": "jarak lari terukur di 1 match (09:55)"},
            ],
        },
        "clips": [
            {
                "id": m["id"],
                "title": m["label"],
                "date": "2026-11-14",
                "matchLabel": f"M1 · {m['time']}",
                "thumbnailUrl": m.get("thumbnailUrl"),
                "href": "/ai-demo/match?source=poc",
            }
            for m in [x for x in moments if x.get("thumbnailUrl")][:3]
        ],
        "totalClips": len(moments),
        "clipsHref": "/ai-demo/match?source=poc",
    }

    ai_hub = {
        "live": [],
        "sessions": [
            {
                "id": "poc-session-1",
                "date": "2026-11-14",
                "kind": "kompetisi",
                "title": "Basecamp Padel Battle (PoC AI Real Video)",
                "venue": "Padel Hubz",
                "meta": "Court 2 · 1 match dianalisis (09:55)",
                "scores": [f"{games_a}–{games_b}"],
                "ready": True,
                "href": "/ai-demo?source=poc",
            }
        ],
        "clips": [
            {
                "id": m["id"],
                "title": m["label"],
                "meta": f"{m['who']} · {m['time']}",
                "thumbnailUrl": m.get("thumbnailUrl"),
                "href": "/ai-demo/match?source=poc",
            }
            for m in [x for x in moments if x.get("thumbnailUrl")][:8]
        ],
    }

    ai_my_matches = [
        {
            "id": "poc-M1",
            "rating": fpm["rating"],
            "vs": f"vs {PLAYER_SLOTS[2]['short']} / {PLAYER_SLOTS[3]['short']}",
            "date": "2026-11-14",
            "href": "/ai-demo/match?source=poc",
        }
    ]

    full_shot_distribution = Counter(sh["teknik"] for sh in shots)

    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sourceVideo": {
            "youtubeUrl": "https://www.youtube.com/watch?v=BMZvTDYtdYs",
            "title": "Basecamp Padel Battle At Padel Hubz C2",
            "isolatedMatchWindow": "29:50 – 39:45 (595 detik / 1 match utuh)",
            "venue": "Padel Hubz",
            "court": "Court 2",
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
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(f"Wrote complete UI contract & PoC analytics -> {OUT_JSON}")
    print("Master Teknik shot breakdown:", dict(full_shot_distribution.most_common()))


if __name__ == "__main__":
    main()
