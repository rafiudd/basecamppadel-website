"use client";

import { useState, useTransition } from "react";
import { inputClass } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { unwrap } from "@/lib/actionState";
import { courtLabel, formatDateShortIndo, formatRupiah, formatSessionDay } from "@/lib/format";
import { RECLUB_ORIGIN } from "@/lib/reclub";
import { previewReclubMeetAction } from "@/app/admin/reclub/actions";
import type { Venue } from "@/lib/database.types";
import type { CoachOption } from "@/lib/eventPrep";
import type { EventWizard } from "./useEventWizard";

function formatTimeRange(startTime: string, durationHours: number): string {
  if (!startTime) return "";
  const [hh, mm] = startTime.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return startTime.slice(0, 5);
  const startTotal = hh * 60 + mm;
  const endTotal = (startTotal + Math.round(durationHours * 60)) % (24 * 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}.${pad(mm)}–${pad(Math.floor(endTotal / 60))}.${pad(endTotal % 60)}`;
}

export function StepReclub({
  w,
  venues,
  coaches,
  clubSlug,
}: {
  w: EventWizard;
  venues: Venue[];
  coaches: CoachOption[];
  clubSlug: string;
}) {
  const [linkInput, setLinkInput] = useState(w.reclub.code ? `${RECLUB_ORIGIN}/m/${w.reclub.code}` : "");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isChecking, startChecking] = useTransition();

  const venue = venues.find((v) => v.id === w.details.venueId);
  const courtNames = w.details.venueCourts
    .filter((c) => w.details.courtIds.includes(c.id))
    .map((c) => courtLabel(c.name));
  const selectedCoach = coaches.find((c) => c.id === w.prep.coach_id);

  const eventName = w.details.title.trim() || (w.isMabar ? "Mabar Basecamp Padel" : "Kompetisi Basecamp Padel");
  const datePart = w.details.eventDate ? formatSessionDay(w.details.eventDate) : "";
  const timePart = formatTimeRange(w.details.startTime, Number(w.details.durationHours) || 2);
  const dateTimeText = [datePart, timePart].filter(Boolean).join(" · ") || "—";
  const venueText = [venue?.name, courtNames.join(", ")].filter(Boolean).join(" · ") || "—";

  const priceNum = Number(w.details.priceAmount) || 0;
  const quotaText = w.isMabar
    ? w.mabar.quota
      ? `${w.mabar.quota} pemain`
      : `${w.mabar.picked.length || w.teams.filled.length * 2} pemain`
    : w.kompetisi.numTeams
    ? `${w.kompetisi.numTeams} tim`
    : "";
  const priceQuotaText = [priceNum > 0 ? formatRupiah(priceNum) : null, quotaText].filter(Boolean).join(" · ") || "—";

  const descriptionText = [
    selectedCoach ? `${eventName} bareng Coach ${selectedCoach.name}.` : `${eventName} bersama Basecamp Padel.`,
    quotaText ? `Kuota ${quotaText}${selectedCoach ? " + 1 coach" : ""}, semua level.` : null,
    "Penilaian & riwayat masuk ke akun basecamppadel.id setelah sesi.",
  ]
    .filter(Boolean)
    .join(" ");

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS contexts
    }
  };

  const handleCopyAll = () => {
    const full = [
      `Nama: ${eventName}`,
      `Tanggal & Jam: ${dateTimeText}`,
      `Venue: ${venueText}`,
      `Harga & Kuota: ${priceQuotaText}`,
      `Deskripsi: ${descriptionText}`,
    ].join("\n");
    copyText("all", full);
  };

  const handleVerifyLink = () => {
    if (!linkInput.trim()) return;
    setLinkError(null);
    startChecking(async () => {
      try {
        const res = unwrap(await previewReclubMeetAction(linkInput));
        const confirmedCount = res.rows.filter((r) => r.status === "confirmed").length;
        w.reclub.setLinked({
          code: res.meet.code,
          name: res.meet.name,
          dateLabel: res.meet.date ? formatDateShortIndo(res.meet.date) : "",
          confirmedCount,
        });
        w.reclub.setSkip(false);
      } catch (e: unknown) {
        setLinkError(e instanceof Error ? e.message : "Link Reclub tidak valid.");
      }
    });
  };

  const clubUrl = `${RECLUB_ORIGIN}/clubs/@${clubSlug}`;
  const effectiveCode = w.reclub.active && !w.reclub.skip ? w.reclub.code : "";
  const effectiveAutoSync = w.reclub.active && !w.reclub.skip && w.reclub.autoSync ? "1" : "0";

  return (
    <div className="bg-ink-2 border border-snow/10 rounded-card p-5 flex flex-col gap-5">
      {/* Hidden inputs for form submission */}
      <input type="hidden" name="reclub_meet_code" value={effectiveCode} />
      <input type="hidden" name="reclub_auto_sync" value={effectiveAutoSync} />

      {/* Header + Toggle */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="font-display font-bold text-lg m-0 text-snow">Mirror ke Reclub</h2>
          <p className="text-xs text-snow/60 m-0 mt-1">
            Event ini juga dibuka di Reclub, peserta yang daftar di sana otomatis masuk ke web.
          </p>
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
          <span className="text-xs font-semibold text-snow/80">{w.reclub.active ? "Aktif" : "Nonaktif"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={w.reclub.active}
            onClick={() => w.reclub.setActive(!w.reclub.active)}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer border-none ${
              w.reclub.active ? "bg-volt" : "bg-snow/20"
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-ink-1 transition-transform ${
                w.reclub.active ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </label>
      </div>

      {w.reclub.active && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
            {/* 1. Data untuk Reclub */}
            <div className="bg-ink-3/60 border border-snow/10 rounded-card p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StepBadge n={1} />
                  <span className="font-display font-bold text-sm text-snow">Data untuk Reclub</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="text-xs font-bold px-3 py-1.5 rounded-card border border-volt/50 text-volt hover:bg-volt/10 cursor-pointer"
                >
                  {copiedKey === "all" ? "Tersalin ✓" : "Salin semua"}
                </button>
              </div>
              <p className="text-xs text-snow/55 m-0">
                Diambil dari langkah sebelumnya. Salin per kolom saat mengisi form di app Reclub.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CopyField
                  label="NAMA"
                  value={eventName}
                  copied={copiedKey === "name"}
                  onCopy={() => copyText("name", eventName)}
                />
                <CopyField
                  label="TANGGAL & JAM"
                  value={dateTimeText}
                  copied={copiedKey === "datetime"}
                  onCopy={() => copyText("datetime", dateTimeText)}
                />
                <CopyField
                  label="VENUE"
                  value={venueText}
                  copied={copiedKey === "venue"}
                  onCopy={() => copyText("venue", venueText)}
                />
                <CopyField
                  label="HARGA · KUOTA"
                  value={priceQuotaText}
                  copied={copiedKey === "price"}
                  onCopy={() => copyText("price", priceQuotaText)}
                />
              </div>

              <CopyField
                label="DESKRIPSI"
                value={descriptionText}
                copied={copiedKey === "desc"}
                onCopy={() => copyText("desc", descriptionText)}
              />
            </div>

            {/* Right Column: Step 2 & Step 3 */}
            <div className="flex flex-col gap-4">
              {/* 2. Buat meet di Reclub */}
              <div className="bg-ink-3/60 border border-snow/10 rounded-card p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <StepBadge n={2} />
                  <span className="font-display font-bold text-sm text-snow">Buat meet di Reclub</span>
                </div>
                <p className="text-xs text-snow/60 m-0 leading-relaxed">
                  Buka klub <strong className="text-snow/85">@{clubSlug}</strong> di app Reclub, buat meet baru,
                  tempel data dari kiri.
                </p>
                <a
                  href={clubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost text-xs py-2.5 text-center no-underline border border-snow/12"
                >
                  Buka klub di Reclub ↗
                </a>
              </div>

              {/* 3. Tempel link meet */}
              <div className="bg-ink-3/60 border border-snow/10 rounded-card p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <StepBadge n={3} />
                  <span className="font-display font-bold text-sm text-snow">Tempel link meet</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold tracking-wider text-snow/50 uppercase">
                    Link atau kode meet
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      className={inputClass}
                      placeholder="https://reclub.co/m/D0DBRA"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-primary text-xs py-2.5 px-4 flex-none"
                      disabled={isChecking || !linkInput.trim()}
                      onClick={handleVerifyLink}
                    >
                      {isChecking ? <Spinner label={null} /> : "Hubungkan"}
                    </button>
                  </div>
                </div>

                {linkError && <div className="text-xs text-coral-soft">{linkError}</div>}

                {w.reclub.preview && !w.reclub.skip && (
                  <div className="rounded-card border border-win/35 bg-win/10 px-3 py-2.5 text-xs">
                    <div className="font-bold text-win-soft">✓ Terhubung · {w.reclub.preview.code}</div>
                    <div className="text-snow/75 mt-0.5">
                      {[
                        w.reclub.preview.name,
                        w.reclub.preview.dateLabel,
                        `${w.reclub.preview.confirmedCount} peserta sudah daftar`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Checkboxes */}
          <div className="flex items-center gap-6 flex-wrap pt-1 text-xs text-snow/80">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="accent-volt"
                checked={w.reclub.autoSync}
                disabled={w.reclub.skip}
                onChange={(e) => w.reclub.setAutoSync(e.target.checked)}
              />
              Sinkron peserta otomatis tiap 10 menit
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="accent-volt"
                checked={w.reclub.skip}
                onChange={(e) => w.reclub.setSkip(e.target.checked)}
              />
              Lewati, hubungkan nanti dari halaman event
            </label>
          </div>
        </>
      )}
    </div>
  );
}

function StepBadge({ n }: { n: number }) {
  return (
    <span className="w-5 h-5 rounded-full bg-volt text-ink-1 text-[11px] font-bold inline-flex items-center justify-center flex-none">
      {n}
    </span>
  );
}

function CopyField({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="bg-ink-2 border border-snow/8 rounded-card p-3 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="text-[10px] font-bold tracking-wider text-snow/45 uppercase">{label}</div>
        <div className="text-xs font-medium text-snow/90 mt-1 break-words leading-relaxed">{value}</div>
      </div>
      <button
        type="button"
        onClick={onCopy}
        title={`Salin ${label}`}
        className="text-xs px-2 py-1 rounded bg-snow/6 hover:bg-snow/12 text-snow/75 hover:text-volt flex-none cursor-pointer border-none"
      >
        {copied ? "✓" : "Salin"}
      </button>
    </div>
  );
}
