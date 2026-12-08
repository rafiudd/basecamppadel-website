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

Writes `<job>/status.json` ({step, state, phase, progress, pid, error, ...}) and appends all output to
`<job>/log.txt`. The website spawns this detached and only reads those two files, so a restart of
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
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from job_common import REPO_ROOT, JobPaths, read_json, write_json  # noqa: E402

SCRIPTS = Path(__file__).resolve().parent
PROGRESS_RE = re.compile(r"Progress: (\d+)/(\d+) \(([\d.]+)%\)")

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
            "pid": os.getpid(),
            "startedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "updatedAt": None,
            "finishedAt": None,
            "error": None,
        }
        self.save()

    def save(self, **changes) -> None:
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
    for i, child_id in enumerate(match_ids):
        child_dir = jobs_dir / child_id
        child_status = child_dir / "status.json"
        base = 0.0
        for sub, label, weight in MATCH_SUBSTEPS:
            cmd = [sys.executable, "-u", str(Path(__file__).resolve()), sub, "--job", str(child_dir)]
            log.write(f"\n[match {i + 1}/{n} · {child_id}] $ {' '.join(cmd)}\n")
            log.flush()
            proc = subprocess.Popen(cmd, cwd=str(REPO_ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            while proc.poll() is None:
                child_pct = 0.0
                if child_status.exists():
                    try:
                        child_pct = float(read_json(child_status).get("progress") or 0.0)
                    except Exception:  # noqa: BLE001 - file may be mid-write
                        pass
                overall = (i + base + weight * child_pct / 100.0) / n * 100.0
                status.save(phase=f"Match {i + 1}/{n} · {label}", progress=round(overall, 1))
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
        log.flush()
    return {"matchesDone": len(done), "matchesFailed": failed}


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
                log.write("===== selesai: matches =====\n")
                return 0

            for label, script, p_from, p_to in STEPS[args.step]:
                status.save(phase=label, progress=p_from)
                last_saved = [0.0]

                def on_line(line: str, p_from=p_from, p_to=p_to) -> None:
                    m = PROGRESS_RE.search(line)
                    if not m:
                        return
                    pct = p_from + (p_to - p_from) * float(m.group(3)) / 100.0
                    if pct - last_saved[0] >= 0.5:
                        last_saved[0] = pct
                        status.save(progress=round(pct, 1))

                run_script(script, paths.root, log, on_line)
                status.save(progress=p_to)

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
            log.write(f"===== selesai: {args.step} =====\n")
            return 0
        except Exception as e:  # noqa: BLE001 - every failure must land in status.json for the website
            log.write(traceback.format_exc())
            status.save(state="error", error=str(e)[:800], finishedAt=time.strftime("%Y-%m-%dT%H:%M:%S"))
            return 1


if __name__ == "__main__":
    sys.exit(main())
