#!/usr/bin/env python3
"""
Runs one step of a local Basecamp AI job and reports progress for the website (`/admin/ai`).

  python poc-ai/scripts/job_runner.py <step> --job poc-ai/jobs/<id>

Steps:
  prepare    cut the match from YouTube / a local file + reference frame   (download_match_clip.py)
  calibrate  homography + crop geometry from the clicked court points      (calibrate_court.py)
  analyze    tracking video + 2D radar, then shots/stats/Gemini -> result  (run_padel_coach_poc.py,
                                                                            shot_and_match_analyzer.py)
  scan       full live only: count players over the whole video            (scan_live_matches.py)
  matches    full live only: for every match job listed in job.json `matchJobs`, run
             prepare -> calibrate -> analyze one after another (one GPU job at a time)

Writes `<job>/status.json` ({step, state, phase, progress, speed, etaSec, pid, error, ...}), appends all output to
`<job>/log.txt` and, when a step ends (done or failed), appends how long it and each phase took to `<job>/runs.json`. The website spawns this detached and only reads those two files, so a restart of
`npm run dev` doesn't lose a running job. Nothing here writes to R2 or MongoDB.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
import time
import traceback
from collections import deque
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from job_common import REPO_ROOT, JobPaths, read_json, write_json  # noqa: E402

SCRIPTS = Path(__file__).resolve().parent
PROGRESS_RE = re.compile(r"Progress: (\d+)/(\d+) \(([\d.]+)%\)")
# Remaining time = remaining % at the pace of roughly the last two minutes (phases run at different speeds)
ETA_WINDOW_SEC = 120.0
ETA_MIN_SEC = 10.0
RUNS_KEEP = 50

STEPS: dict[str, list[tuple[str, str, float, float]]] = {
    # step -> [(phase label, script, progress from, progress to)]
    "prepare": [("Mengambil & memotong video", "download_match_clip.py", 0.0, 100.0)],
    "calibrate": [("Menghitung kalibrasi lapangan", "calibrate_court.py", 0.0, 100.0)],
    "analyze": [
        ("Tracking pemain & bola", "run_padel_coach_poc.py", 0.0, 90.0),
        ("Analisis pukulan & catatan Gemini", "shot_and_match_analyzer.py", 90.0, 100.0),
    ],
    "scan": [("Scan pemain di seluruh live", "scan_live_matches.py", 0.0, 100.0)],
}
# Share of one match's time per sub-step, for the overall progress of `matches`
MATCH_SUBSTEPS = [("prepare", "Potong video", 0.08), ("calibrate", "Kalibrasi", 0.02), ("analyze", "Proses AI", 0.90)]


class Status:
    def __init__(self, paths: JobPaths, step: str):
        self.paths = paths
        self.data = {
            "step": step,
            "state": "running",
            "phase": None,
            "progress": 0.0,
            "speed": None,  # e.g. "unduh 5.2MiB/s", "bola TrackNet 100 fps" (text after "|" of a Progress line)
            "etaSec": None,  # estimated seconds left for the whole step; None = not known yet
            "pid": os.getpid(),
            "startedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "updatedAt": None,
            "finishedAt": None,
            "error": None,
        }
        self._samples: deque[tuple[float, float]] = deque()
        self.save()

    def _update_eta(self, pct: float) -> None:
        now = time.monotonic()
        if self._samples and pct < self._samples[-1][1]:  # went back (e.g. a phase restarted): start over
            self._samples.clear()
        self._samples.append((now, pct))
        while len(self._samples) > 2 and now - self._samples[1][0] >= ETA_WINDOW_SEC:
            self._samples.popleft()
        t0, p0 = self._samples[0]
        dt, dp = now - t0, pct - p0
        if pct >= 100.0:
            self.data["etaSec"] = 0
        elif dt >= ETA_MIN_SEC and dp > 0.2:
            self.data["etaSec"] = round((100.0 - pct) * dt / dp)

    def save(self, **changes) -> None:
        if "progress" in changes:
            self._update_eta(float(changes["progress"]))
        self.data.update(changes)
        self.data["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S")
        write_json(self.paths.status_json, self.data)


def run_script(script: str, job_dir: Path, log, on_line) -> None:
    cmd = [sys.executable, "-u", str(SCRIPTS / script), "--job", str(job_dir)]
    log.write(f"\n$ {' '.join(cmd)}\n")
    log.flush()
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
    proc = subprocess.Popen(
        cmd,
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
    )
    assert proc.stdout is not None
    tail: list[str] = []
    for line in proc.stdout:
        log.write(line)
        log.flush()
        tail = (tail + [line.rstrip()])[-12:]
        on_line(line)
    code = proc.wait()
    if code != 0:
        last = next((t for t in reversed(tail) if t.strip()), "")
        raise RuntimeError(f"{script} berhenti dengan kode {code}. {last}")


def run_matches(paths: JobPaths, status: "Status", log) -> dict:
    """Runs each listed match job through prepare -> calibrate -> analyze, one at a time. A failed
    match is recorded and skipped; the others still run."""
    job = read_json(paths.job_json)
    match_ids: list[str] = job.get("matchJobs") or []
    if not match_ids:
        raise RuntimeError("Belum ada match yang dipilih untuk diproses.")
    jobs_dir = paths.root.parent
    n = len(match_ids)
    done: list[str] = []
    failed: list[dict] = []
    timings: list[dict] = []
    for i, child_id in enumerate(match_ids):
        child_dir = jobs_dir / child_id
        child_status = child_dir / "status.json"
        base = 0.0
        t_match = time.monotonic()
        for sub, label, weight in MATCH_SUBSTEPS:
            cmd = [sys.executable, "-u", str(Path(__file__).resolve()), sub, "--job", str(child_dir)]
            log.write(f"\n[match {i + 1}/{n} · {child_id}] $ {' '.join(cmd)}\n")
            log.flush()
            proc = subprocess.Popen(cmd, cwd=str(REPO_ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            while proc.poll() is None:
                child: dict = {}
                if child_status.exists():
                    try:
                        child = read_json(child_status)
                    except Exception:  # noqa: BLE001 - file may be mid-write
                        pass
                child_pct = float(child.get("progress") or 0.0)
                overall = (i + base + weight * child_pct / 100.0) / n * 100.0
                status.save(
                    phase=f"Match {i + 1}/{n} · {label}",
                    progress=round(overall, 1),
                    speed=child.get("speed"),
                    phaseEtaSec=child.get("etaSec"),
                )
                time.sleep(2.0)
            if proc.returncode != 0:
                err = None
                try:
                    err = read_json(child_status).get("error")
                except Exception:  # noqa: BLE001
                    pass
                failed.append({"id": child_id, "step": sub, "error": err or f"kode {proc.returncode}"})
                log.write(f"[match {i + 1}/{n} · {child_id}] GAGAL di {sub}: {err}\n")
                break
            base += weight
        else:
            done.append(child_id)
            log.write(f"[match {i + 1}/{n} · {child_id}] selesai\n")
        timings.append({
            "label": f"Match {i + 1}",
            "sec": round(time.monotonic() - t_match, 1),
            "videoSec": video_seconds(JobPaths(child_dir)),
            "ok": child_id in done,
        })
        log.flush()
    return {"matchesDone": len(done), "matchesFailed": failed, "matchTimings": timings}


def video_seconds(paths: JobPaths) -> float | None:
    try:
        return round(float(read_json(paths.clip_info)["duration_sec"]), 1)
    except Exception:  # noqa: BLE001 - not cut yet
        return None


def analyze_breakdown(paths: JobPaths, tracking_sec: float) -> list[dict]:
    """Splits the tracking phase into ball (TrackNet), players (pose + 2D radar), the tracking video
    render, and the rest (model loading, saving), from the timings the tracking script stores in
    ball_track.json / tracks.json."""
    try:
        ball = float(read_json(paths.ball_track)["elapsedSec"])
    except Exception:  # noqa: BLE001 - colour tracker fallback has no separate ball pass
        ball = 0.0
    try:
        tracks = read_json(paths.tracks)
        players = float(tracks["full_match_processing_sec"])
        render = float(tracks.get("render_sec") or 0.0)
    except Exception:  # noqa: BLE001
        return []
    parts = [
        ("Bola (TrackNet)", ball),
        ("Pemain & peta 2D", players),
        ("Render video tracking", render),
        ("Muat model & simpan", tracking_sec - ball - players - render),
    ]
    return [{"label": label, "sec": round(sec, 1)} for label, sec in parts if sec >= 1.0]


def phase_label(paths: JobPaths, step: str, label: str) -> str:
    """A full live isn't cut in `prepare`: it is downloaded whole (YouTube) or used in place (file)."""
    if step != "prepare":
        return label
    job = read_json(paths.job_json)
    if job.get("mode") != "live":
        return label
    return "Mengunduh video live" if job["source"]["type"] == "youtube" else "Membaca video live"


def recalibrate(paths: JobPaths, status: "Status", log, phases: list[dict]) -> None:
    """After a re-download the saved court points are still valid (scaled to the new size by
    download_match_clip.py): compute the calibration again right away so the admin doesn't have to.
    A failure only means the admin saves the calibration by hand, as on a new job."""
    points = (read_json(paths.job_json).get("calibration") or {}).get("points") or []
    if len(points) < 4:
        return
    status.save(phase="Menghitung ulang kalibrasi dari titik yang tersimpan", speed=None)
    t = time.monotonic()
    try:
        run_script("calibrate_court.py", paths.root, log, lambda _line: None)
        phases.append({"label": "Kalibrasi ulang", "sec": round(time.monotonic() - t, 1)})
    except Exception as e:  # noqa: BLE001
        log.write(f"Kalibrasi ulang otomatis gagal, simpan kalibrasi lagi di studio: {e}\n")


def record_run(paths: JobPaths, status: "Status", t0: float, phases: list[dict], extra: dict | None = None) -> None:
    """Appends this step's timing to runs.json (newest last, capped at RUNS_KEEP). Never fails the step."""
    try:
        runs = read_json(paths.runs) if paths.runs.exists() else []
        if not isinstance(runs, list):
            runs = []
        runs.append({
            "step": status.data["step"],
            "state": status.data["state"],
            "startedAt": status.data["startedAt"],
            "finishedAt": status.data["finishedAt"],
            "durationSec": round(time.monotonic() - t0, 1),
            "videoSec": video_seconds(paths),
            "phases": phases,
            **(extra or {}),
        })
        write_json(paths.runs, runs[-RUNS_KEEP:])
    except Exception:  # noqa: BLE001
        pass


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("step", choices=sorted([*STEPS, "matches"]))
    parser.add_argument("--job", required=True)
    args = parser.parse_args()

    paths = JobPaths(Path(args.job).resolve())
    if not paths.job_json.exists():
        print(f"job.json tidak ditemukan di {paths.root}", file=sys.stderr)
        return 2
    status = Status(paths, args.step)
    t0 = time.monotonic()
    phases: list[dict] = []

    with open(paths.log, "a", encoding="utf-8") as log:
        log.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} · langkah: {args.step} =====\n")
        try:
            if args.step == "matches":
                summary = run_matches(paths, status, log)
                status.save(
                    state="done",
                    progress=100.0,
                    summary=summary,
                    error=(f"{len(summary['matchesFailed'])} match gagal" if summary["matchesFailed"] else None),
                    finishedAt=time.strftime("%Y-%m-%dT%H:%M:%S"),
                )
                record_run(paths, status, t0, summary["matchTimings"])
                log.write("===== selesai: matches =====\n")
                return 0

            for label, script, p_from, p_to in STEPS[args.step]:
                label = phase_label(paths, args.step, label)
                status.save(phase=label, progress=p_from, speed=None)
                t_phase = time.monotonic()
                last_saved = [0.0]

                def on_line(line: str, p_from=p_from, p_to=p_to) -> None:
                    m = PROGRESS_RE.search(line)
                    if not m:
                        return
                    pct = p_from + (p_to - p_from) * float(m.group(3)) / 100.0
                    if pct - last_saved[0] >= 0.5:
                        last_saved[0] = pct
                        speed = line[m.end():].lstrip(" |").split("|")[0].strip()
                        status.save(progress=round(pct, 1), speed=speed or None)

                run_script(script, paths.root, log, on_line)
                status.save(progress=p_to)
                sec = time.monotonic() - t_phase
                parts = analyze_breakdown(paths, sec) if script == "run_padel_coach_poc.py" else []
                phases.extend(parts or [{"label": label, "sec": round(sec, 1)}])

            if args.step == "prepare":
                recalibrate(paths, status, log, phases)

            if args.step == "analyze" and paths.result.exists():
                result = read_json(paths.result)
                status.save(summary={
                    "shots": result.get("shotCount"),
                    "rallies": result.get("rallyCount"),
                    "score": (result.get("score") or {}).get("label"),
                    "scoreSource": (result.get("score") or {}).get("source"),
                    "gemini": ((result.get("geminiAnalysis") or {}).get("meta") or {}).get("status"),
                    "ballReliable": (result.get("quality") or {}).get("ballReliable"),
                    "ballRate": (result.get("quality") or {}).get("ballDetectionRate"),
                    "warnings": (result.get("quality") or {}).get("warnings") or [],
                })
            status.save(state="done", progress=100.0, finishedAt=time.strftime("%Y-%m-%dT%H:%M:%S"))
            record_run(paths, status, t0, phases)
            log.write(f"===== selesai: {args.step} =====\n")
            return 0
        except Exception as e:  # noqa: BLE001 - every failure must land in status.json for the website
            log.write(traceback.format_exc())
            status.save(state="error", error=str(e)[:800], finishedAt=time.strftime("%Y-%m-%dT%H:%M:%S"))
            record_run(paths, status, t0, phases)
            return 1


if __name__ == "__main__":
    sys.exit(main())
