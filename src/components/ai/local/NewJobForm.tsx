"use client";

import { useState } from "react";
import {
  JOB_KINDS,
  parseTimecode,
  type JobKind,
  type JobMode,
  type LocalJob,
} from "@/lib/aiLocal";
import { studioApi } from "./api";

const PLAYER_SLOTS = [
  "A1 · tim dekat kamera, kiri",
  "A2 · tim dekat kamera, kanan",
  "B1 · tim jauh, kiri",
  "B2 · tim jauh, kanan",
];

/**
 * "Analisis baru": where the recording is and what we already know about it. A full live is scanned
 * and cut into matches later; a single match needs its minutes up front.
 */
export function NewJobForm({
  onCreated,
  onCancel,
}: {
  onCreated: (job: LocalJob) => void;
  onCancel?: () => void;
}) {
  const [mode, setMode] = useState<JobMode>("live");
  const [sourceType, setSourceType] = useState<"youtube" | "file">("youtube");
  const [url, setUrl] = useState("");
  const [filePath, setFilePath] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<JobKind>("mabar");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [venue, setVenue] = useState("");
  const [court, setCourt] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [players, setPlayers] = useState(["", "", "", ""]);
  const [officialScore, setOfficialScore] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startSec = parseTimecode(start);
  const endSec = parseTimecode(end);
  const durationSec =
    startSec !== null && endSec !== null ? endSec - startSec : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { job } = await studioApi<{ job: LocalJob }>("/api/ai-local/jobs", {
        method: "POST",
        body: {
          mode,
          sourceType,
          url,
          filePath,
          title,
          kind,
          date,
          venue,
          court,
          start,
          end,
          players,
          officialScore,
        },
      });
      onCreated(job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold">Analisis rekaman baru</h2>
        <p className="text-sm text-snow/60 mt-1">
          Kamera harus statis di belakang salah satu baseline (seperti kamera
          livestream court).
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="label">Isi rekaman</legend>
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Isi rekaman"
        >
          {(
            [
              ["live", "Live penuh (banyak match)"],
              ["match", "Satu match"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={`btn ${mode === value ? "btn-volt" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-snow/50">
          {mode === "live"
            ? "Seluruh video live diambil, AI men-scan jumlah pemain di lapangan untuk menemukan tiap match, lalu kamu review potongannya sebelum dianalisis."
            : "Kamu sudah tahu menit mulai & selesai match-nya."}
        </p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="label">Sumber video</legend>
        <div className="flex gap-2" role="radiogroup" aria-label="Sumber video">
          {(
            [
              ["youtube", "Link YouTube / URL"],
              ["file", "File di komputer ini"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={sourceType === value}
              onClick={() => setSourceType(value)}
              className={`btn ${sourceType === value ? "btn-volt" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        {sourceType === "youtube" ? (
          <input
            className="field"
            type="url"
            required
            placeholder="https://www.youtube.com/watch?v=..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label="URL video"
          />
        ) : (
          <>
            <input
              className="field font-mono"
              required
              placeholder="D:\Rekaman\court2-sabtu.mp4"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              aria-label="Path file video"
            />
            <p className="text-xs text-snow/50">
              Path lengkap file di laptop ini. File tidak diunggah ke mana pun.
            </p>
          </>
        )}
      </fieldset>

      {mode === "match" && (
        <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <legend className="label sm:col-span-3">Potongan match</legend>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-snow/60">
              Mulai (menit:detik di video)
            </span>
            <input
              className="field font-mono"
              required
              placeholder="29:50"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-snow/60">Selesai</span>
            <input
              className="field font-mono"
              required
              placeholder="39:45"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-1 justify-end">
            <span className="text-xs text-snow/60">Durasi</span>
            <span
              className={`h-[43px] flex items-center text-sm ${durationSec !== null && durationSec < 20 ? "text-coral-soft" : "text-snow/80"}`}
            >
              {durationSec === null
                ? "–"
                : durationSec < 20
                  ? "Selesai harus setelah mulai"
                  : `${Math.floor(durationSec / 60)} mnt ${Math.round(durationSec % 60)} dtk`}
            </span>
          </div>
        </fieldset>
      )}

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <legend className="label sm:col-span-2">Info sesi</legend>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-xs text-snow/60">Judul</span>
          <input
            className="field"
            required
            maxLength={120}
            placeholder="Mabar Sabtu Malam"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-snow/60">Jenis</span>
          <select
            className="field"
            value={kind}
            onChange={(e) => setKind(e.target.value as JobKind)}
          >
            {JOB_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-snow/60">Tanggal main</span>
          <input
            className="field"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-snow/60">Venue</span>
          <input
            className="field"
            maxLength={80}
            placeholder="Padel Hubz"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-snow/60">Court</span>
          <input
            className="field"
            maxLength={40}
            placeholder="Court 2"
            value={court}
            onChange={(e) => setCourt(e.target.value)}
          />
        </label>
      </fieldset>

      {mode === "match" && (
        <>
          <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <legend className="label sm:col-span-2">Pemain (opsional)</legend>
            {PLAYER_SLOTS.map((label, i) => (
              <label key={label} className="flex flex-col gap-1">
                <span className="text-xs text-snow/60">{label}</span>
                <input
                  className="field"
                  maxLength={40}
                  value={players[i]}
                  onChange={(e) =>
                    setPlayers((p) =>
                      p.map((v, j) => (j === i ? e.target.value : v)),
                    )
                  }
                />
              </label>
            ))}
            <p className="text-xs text-snow/50 sm:col-span-2">
              Kiri/kanan dilihat dari layar. Kalau kosong, nama tampil sebagai
              &quot;Pemain A1&quot; dan seterusnya.
            </p>
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className="label mb-0">
              Skor resmi (opsional, disarankan)
            </span>
            <input
              className="field font-mono"
              maxLength={40}
              placeholder="6-4  atau  6-4, 3-6"
              value={officialScore}
              onChange={(e) => setOfficialScore(e.target.value)}
            />
            <span className="text-xs text-snow/50">
              AI belum bisa membaca skor. Tanpa skor resmi, skor di hasil hanya{" "}
              <b>tebakan</b> dari jumlah rally.
            </span>
          </label>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-coral-soft">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-volt" disabled={saving}>
          {saving ? "Menyimpan…" : "Buat job"}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Batal
          </button>
        )}
      </div>
    </form>
  );
}
