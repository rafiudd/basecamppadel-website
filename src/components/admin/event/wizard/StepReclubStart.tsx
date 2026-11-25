"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { inputClass } from "@/components/ui/Field";
import { unwrap } from "@/lib/actionState";
import { formatDateShortIndo } from "@/lib/format";
import { RECLUB_ORIGIN, reclubMeetUrl, type ReclubClubMeet } from "@/lib/reclub";
import { listReclubMeetsAction, previewReclubMeetAction } from "@/app/admin/reclub/actions";
import { StepSection } from "./parts";
import type { EventWizard } from "./useEventWizard";

export function StepReclubStart({
  w,
  clubSlug,
}: {
  w: EventWizard;
  clubSlug: string;
}) {
  const [clubMeets, setClubMeets] = useState<ReclubClubMeet[] | null>(null);
  const [clubError, setClubError] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState(w.reclub.code ? reclubMeetUrl(w.reclub.code) : "");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    listReclubMeetsAction().then((res) =>
      "meets" in res ? setClubMeets(res.meets) : setClubError(res.error),
    );
  }, []);

  const loadMeet = (input: string, key: string) => {
    if (!input.trim()) return;
    setLoadError(null);
    setLoadingKey(key);
    startTransition(async () => {
      try {
        const res = unwrap(await previewReclubMeetAction(input));
        w.reclub.applyStart(res.meet, res.rows);
        setLinkInput(reclubMeetUrl(res.meet.code));
      } catch (e: unknown) {
        setLoadError(e instanceof Error ? e.message : "Gagal mengambil data meet dari Reclub.");
      } finally {
        setLoadingKey(null);
      }
    });
  };

  const preview = w.reclub.preview;

  return (
    <StepSection
      title="Impor dari Reclub (Opsional)"
      sub="Pilih meet klub atau tempel link Reclub agar nama, jadwal, venue, harga, kuota, dan peserta terisi otomatis di langkah berikutnya. Atau lewati untuk buat manual."
    >
      {/* Selected / Loaded Meet Summary */}
      {preview && (
        <div className="rounded-card border border-win/35 bg-win/10 p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-bold text-base text-win-soft">
                  ✓ Data meet diambil · {preview.code}
                </span>
                <a
                  href={reclubMeetUrl(preview.code)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-volt no-underline hover:underline"
                >
                  Buka di Reclub ↗
                </a>
              </div>
              <div className="text-sm font-semibold text-snow mt-1">{preview.name}</div>
              <div className="text-xs text-snow/70 mt-0.5">
                {[
                  preview.dateLabel ? formatDateShortIndo(preview.dateLabel) : null,
                  preview.matchedVenueName
                    ? `Venue: ${preview.matchedVenueName} (otomatis cocok)`
                    : preview.venueName
                    ? `Venue Reclub: ${preview.venueName} (pilih di Detail)`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                w.reclub.clear();
                setLinkInput("");
              }}
              className="btn text-xs py-1.5 px-3"
            >
              Lepas / Ganti meet
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone="win">Confirmed: {preview.confirmedCount}</Badge>
            <Badge tone="volt">Waitlist: {preview.waitlistCount}</Badge>
            <Badge tone="blue">Diundang: {preview.invitedCount}</Badge>
            <Badge tone="coral">Request: {preview.requestCount}</Badge>
          </div>

          <div className="text-xs text-snow/75">
            {preview.linkedConfirmedCount > 0 && (
              <span>{preview.linkedConfirmedCount} peserta confirmed sudah otomatis dicentang. </span>
            )}
            {preview.unlinkedConfirmedCount > 0 && (
              <span className="text-volt">
                {preview.unlinkedConfirmedCount} peserta confirmed belum tertaut — bisa dicocokkan di langkah Peserta.
              </span>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-snow/85 cursor-pointer w-fit">
            <input
              type="checkbox"
              className="accent-volt"
              checked={w.reclub.autoSync}
              onChange={(e) => w.reclub.setAutoSync(e.target.checked)}
            />
            Sinkron peserta & status otomatis tiap 10 menit
          </label>
        </div>
      )}

      {/* Paste Link Box */}
      <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-2.5">
        <div className="text-xs font-bold tracking-wider text-snow/60 uppercase">
          Tempel link atau kode meet Reclub
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <input
            type="text"
            className={inputClass}
            placeholder="https://reclub.co/m/D0DBRA atau D0DBRA"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                loadMeet(linkInput, "link");
              }
            }}
          />
          <button
            type="button"
            className="btn btn-volt text-xs py-2.5 px-4 flex-none"
            disabled={isPending || !linkInput.trim()}
            onClick={() => loadMeet(linkInput, "link")}
          >
            {loadingKey === "link" ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner label={null} /> Mengambil…
              </span>
            ) : (
              "Ambil data meet"
            )}
          </button>
        </div>
        {loadError && <div className="text-xs text-coral-soft">{loadError}</div>}
      </div>

      {/* Upcoming Club Meets */}
      <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-bold tracking-wider text-snow/60 uppercase">
              Atau pilih meet mendatang di klub @{clubSlug}
            </div>
            <div className="text-xs text-snow/50 mt-0.5">
              Klik salah satu meet publik untuk langsung mengisi wizard.
            </div>
          </div>
          <a
            href={`${RECLUB_ORIGIN}/clubs/@${clubSlug}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-volt no-underline hover:underline"
          >
            Buka klub di Reclub ↗
          </a>
        </div>

        {clubMeets === null && !clubError && (
          <div className="text-xs text-snow/60 flex items-center gap-2 py-2">
            <Spinner label={null} /> Memuat daftar meet dari Reclub…
          </div>
        )}
        {clubError && <div className="text-xs text-coral-soft">{clubError}</div>}
        {clubMeets?.length === 0 && (
          <div className="text-xs text-snow/55 py-2">Tidak ada meet mendatang di klub Reclub.</div>
        )}

        {clubMeets && clubMeets.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
            {clubMeets.map((m) => {
              const selected = preview?.code === m.code;
              const busy = loadingKey === `club:${m.code}`;
              return (
                <button
                  key={m.code}
                  type="button"
                  disabled={isPending}
                  onClick={() => loadMeet(m.code, `club:${m.code}`)}
                  className={`text-left rounded-card p-3 border transition-colors cursor-pointer ${
                    selected
                      ? "bg-win/12 border-win/50"
                      : "bg-ink-3/70 border-snow/10 hover:border-volt/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-snow truncate">{m.name}</span>
                    <span className="text-[11px] font-mono text-snow/55 flex-none">
                      {busy ? "Memuat…" : m.code}
                    </span>
                  </div>
                  <div className="text-xs text-snow/60 mt-1">
                    {formatDateShortIndo(m.date)} · {m.time} WIB · {m.confirmed}
                    {m.quota ? `/${m.quota}` : ""} confirmed
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </StepSection>
  );
}
