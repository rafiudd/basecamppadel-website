"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { inputClass } from "@/components/ui/Field";
import { unwrap } from "@/lib/actionState";
import { formatWhatsapp } from "@/lib/accountRules";
import { formatDateShortIndo } from "@/lib/format";
import {
  CRM_STAGES,
  CRM_TIME_LABELS,
  type CrmCard,
  type CrmStage,
  type CrmTimeSlot,
} from "@/lib/crm";
import {
  addCrmNoteAction,
  createManualLeadAction,
  saveCrmContactAction,
  sendCrmWhatsAppAction,
} from "@/app/admin/crm/actions";

type Props = {
  cards: CrmCard[];
  upcomingMabar: { id: string; title: string; dateLabel: string } | null;
};

const INITIAL_COLUMN_LIMIT = 5;
const COLUMN_PAGE_STEP = 20;

export function CrmBoardClient({ cards, upcomingMabar }: Props) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [genderFilter, setGenderFilter] = useState<"all" | "M" | "F">("all");
  const [timeFilter, setTimeFilter] = useState<"all" | CrmTimeSlot>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(cards[0]?.key ?? null);
  const [colLimits, setColLimits] = useState<Record<string, number>>({});
  const [waDraft, setWaDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Modals
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [leadName, setLeadName] = useState("");
  const [leadGender, setLeadGender] = useState<"M" | "F">("M");
  const [leadWa, setLeadWa] = useState("");
  const [leadNotes, setLeadNotes] = useState("");

  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waMessage, setWaMessage] = useState("");

  const [isPending, startTransition] = useTransition();

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, "");
    return cards.filter((c) => {
      if (genderFilter !== "all" && c.gender !== genderFilter) return false;
      if (timeFilter !== "all" && c.preferredTime !== timeFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.reclubUsername ?? ""} ${c.whatsapp ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cards, searchQuery, genderFilter, timeFilter]);

  const byStage = useMemo(() => {
    const map: Record<CrmStage, CrmCard[]> = {
      new_reclub: [],
      mabar_coach: [],
      ready_battle: [],
      has_pin: [],
    };
    for (const c of filteredCards) map[c.stage].push(c);
    return map;
  }, [filteredCards]);

  const selected = useMemo(() => {
    return filteredCards.find((c) => c.key === selectedKey) ?? filteredCards[0] ?? null;
  }, [filteredCards, selectedKey]);

  const currentWaValue = selected
    ? waDraft[selected.key] ?? (selected.whatsapp ? formatWhatsapp(selected.whatsapp) : "")
    : "";

  const run = (fn: () => Promise<string>) => {
    setNotice(null);
    startTransition(async () => {
      try {
        const msg = await fn();
        if (msg) setNotice({ tone: "ok", text: msg });
        router.refresh();
      } catch (e: unknown) {
        setNotice({ tone: "err", text: e instanceof Error ? e.message : "Terjadi kesalahan." });
      }
    });
  };

  const handleSaveWa = () => {
    if (!selected) return;
    run(async () => {
      unwrap(
        await saveCrmContactAction({
          playerId: selected.playerId,
          reclubUserId: selected.reclubUserId,
          leadId: selected.leadId,
          name: selected.name,
          gender: selected.gender,
          whatsapp: currentWaValue,
        }),
      );
      return `Nomor WhatsApp ${selected.name} tersimpan.`;
    });
  };

  const openWaModal = () => {
    if (!selected) return;
    const firstName = selected.name.split(" ")[0];
    const eventLine = upcomingMabar
      ? `Ada jadwal ${upcomingMabar.title} (${upcomingMabar.dateLabel}). Mau ikut?`
      : "Yuk ikutan sesi mabar Basecamp Padel berikutnya!";
    setWaMessage(`Halo ${firstName}! ${eventLine}`);
    setWaModalOpen(true);
  };

  const handleSendWa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    run(async () => {
      unwrap(
        await sendCrmWhatsAppAction({
          playerId: selected.playerId,
          reclubUserId: selected.reclubUserId,
          whatsapp: currentWaValue,
          message: waMessage,
        }),
      );
      setWaModalOpen(false);
      return `Pesan WA terkirim ke ${selected.name}.`;
    });
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !noteDraft.trim()) return;
    run(async () => {
      unwrap(
        await addCrmNoteAction({
          playerId: selected.playerId,
          reclubUserId: selected.reclubUserId,
          summary: noteDraft,
        }),
      );
      setNoteDraft("");
      return "Catatan ditambahkan.";
    });
  };

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim()) return;
    run(async () => {
      unwrap(
        await createManualLeadAction({
          name: leadName,
          gender: leadGender,
          whatsapp: leadWa,
          notes: leadNotes,
        }),
      );
      setLeadName("");
      setLeadWa("");
      setLeadNotes("");
      setAddLeadOpen(false);
      return `Lead ${leadName} ditambahkan ke CRM.`;
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display font-bold text-page leading-heading m-0">CRM pemain</h1>
          <p className="text-sm text-snow/65 m-0">
            Alur Basecamp: Mabar with Coach 3× → Mexicano Battle → dapat pin → coaching per pin di Kelas. Kartu
            pindah otomatis dari data event.
          </p>
        </div>
        <button type="button" className="btn btn-volt" onClick={() => setAddLeadOpen(true)}>
          + Tambah lead
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-card px-4 py-3 text-sm border ${
            notice.tone === "ok"
              ? "bg-win/10 border-win/30 text-win-soft"
              : "bg-loss/10 border-loss/30 text-coral-soft"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-ink-2 border border-snow/10 rounded-card px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4 flex-wrap flex-1">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, @username Reclub, atau WA…"
            className={`${inputClass} !py-1.5 !text-xs w-full sm:w-64`}
          />

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold tracking-wider text-snow/50 uppercase mr-1">Gender</span>
            <FilterPill active={genderFilter === "all"} onClick={() => setGenderFilter("all")}>
              Semua
            </FilterPill>
            <FilterPill active={genderFilter === "M"} onClick={() => setGenderFilter("M")}>
              Laki-laki
            </FilterPill>
            <FilterPill active={genderFilter === "F"} onClick={() => setGenderFilter("F")}>
              Perempuan
            </FilterPill>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold tracking-wider text-snow/50 uppercase mr-1">Jam main</span>
            <FilterPill active={timeFilter === "all"} onClick={() => setTimeFilter("all")}>
              Semua
            </FilterPill>
            <FilterPill active={timeFilter === "pagi"} onClick={() => setTimeFilter("pagi")}>
              Pagi · sebelum 11.00
            </FilterPill>
            <FilterPill active={timeFilter === "sore"} onClick={() => setTimeFilter("sore")}>
              Sore · 11.00–18.00
            </FilterPill>
            <FilterPill active={timeFilter === "malam"} onClick={() => setTimeFilter("malam")}>
              Malam · setelah 18.00
            </FilterPill>
          </div>
        </div>

        <div className="text-xs text-snow/65 font-semibold">{filteredCards.length} pemain cocok</div>
      </div>

      {/* Main Layout: Kanban Board + Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4 items-start">
        {/* Kanban Columns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CRM_STAGES.map((stage) => {
            const list = byStage[stage.key];
            const limit = colLimits[stage.key] ?? INITIAL_COLUMN_LIMIT;
            const shown = list.slice(0, limit);
            const remaining = Math.max(0, list.length - limit);

            return (
              <div
                key={stage.key}
                className="bg-ink-2 border border-snow/10 rounded-card p-3 flex flex-col gap-2.5 min-h-[260px]"
              >
                <div className="flex items-start justify-between gap-2 pb-1 border-b border-snow/8">
                  <div>
                    <div className="font-display font-bold text-sm text-snow">{stage.title}</div>
                    <div className="text-[11px] text-snow/50">{stage.subtitle}</div>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-snow/8 text-snow/75">
                    {list.length}
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {shown.length === 0 ? (
                    <div className="text-xs text-snow/40 py-6 text-center">Belum ada pemain</div>
                  ) : (
                    shown.map((card) => {
                      const active = selected?.key === card.key;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => setSelectedKey(card.key)}
                          className={`text-left rounded-card p-3 transition-colors cursor-pointer border ${
                            active
                              ? "bg-ink-3 border-volt/60 ring-1 ring-volt/40"
                              : "bg-ink-3/70 border-snow/8 hover:border-snow/20"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Avatar name={card.name} photoUrl={card.photoUrl} size={32} />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-snow truncate">{card.name}</div>
                              <div className="text-[11px] text-snow/50 truncate">
                                {card.reclubUsername
                                  ? `@${card.reclubUsername}`
                                  : card.lastActivityDate
                                    ? `Terakhir ${formatDateShortIndo(card.lastActivityDate)}`
                                    : "Lead baru"}
                              </div>
                            </div>
                          </div>

                          {/* Stage Progress / Pin Indicator */}
                          {stage.key === "has_pin" && card.pinName ? (
                            <div className="mt-2">
                              <Badge tone="volt">{card.pinName}</Badge>
                            </div>
                          ) : stage.key === "mabar_coach" || stage.key === "ready_battle" ? (
                            <div className="mt-2 flex items-center gap-1">
                              {[0, 1, 2].map((idx) => (
                                <span
                                  key={idx}
                                  className={`h-1 flex-1 rounded-full ${
                                    idx < Math.min(3, card.mabarCount) ? "bg-volt" : "bg-snow/12"
                                  }`}
                                />
                              ))}
                              <span className="text-[10px] text-snow/55 ml-1">{card.mabarCount}/3</span>
                            </div>
                          ) : null}

                          {!card.whatsapp && (
                            <div className="mt-2 text-[11px] text-coral-soft">Belum ada nomor WA</div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {(remaining > 0 || limit > INITIAL_COLUMN_LIMIT) && (
                  <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                    {remaining > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setColLimits((prev) => ({
                            ...prev,
                            [stage.key]: (prev[stage.key] ?? INITIAL_COLUMN_LIMIT) + COLUMN_PAGE_STEP,
                          }))
                        }
                        className="text-xs font-semibold text-snow/65 hover:text-volt cursor-pointer"
                      >
                        Muat +{Math.min(COLUMN_PAGE_STEP, remaining)} lagi ({remaining} tersisa)
                      </button>
                    ) : (
                      <span />
                    )}
                    {limit > INITIAL_COLUMN_LIMIT && (
                      <button
                        type="button"
                        onClick={() =>
                          setColLimits((prev) => ({
                            ...prev,
                            [stage.key]: INITIAL_COLUMN_LIMIT,
                          }))
                        }
                        className="text-xs text-snow/45 hover:text-snow cursor-pointer"
                      >
                        Ringkas
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right Detail Panel */}
        <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-4 xl:sticky xl:top-4">
          {!selected ? (
            <div className="py-12 text-center text-sm text-snow/50">
              Pilih kartu pemain untuk melihat detail perjalanan dan riwayat.
            </div>
          ) : (
            <>
              {/* Profile Header */}
              <div className="flex items-start gap-3">
                <Avatar name={selected.name} photoUrl={selected.photoUrl} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-base text-snow truncate">{selected.name}</div>
                  <div className="text-xs text-snow/55">
                    {[
                      selected.reclubUsername ? `Reclub @${selected.reclubUsername}` : null,
                      selected.gender === "M" ? "L" : selected.gender === "F" ? "P" : null,
                      selected.pinName ?? "belum punya pin",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                {selected.playerId && (
                  <Link
                    href={`/admin/players?edit=${selected.playerId}`}
                    className="text-xs text-snow/60 hover:text-volt no-underline"
                  >
                    Profil →
                  </Link>
                )}
              </div>

              {/* Tags: Time & Venues */}
              {(selected.preferredTime || selected.venues.length > 0) && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selected.preferredTime && (
                    <Badge tone="faint">{CRM_TIME_LABELS[selected.preferredTime]}</Badge>
                  )}
                  {selected.venues.map((v) => (
                    <Badge key={v} tone="faint">
                      {v}
                    </Badge>
                  ))}
                </div>
              )}

              {/* Journey Steps 1-4 */}
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Perjalanan</div>
                <div className="flex flex-col gap-1.5">
                  {CRM_STAGES.map((st) => {
                    const currentStep = CRM_STAGES.find((s) => s.key === selected.stage)?.step ?? 1;
                    const done = st.step < currentStep || (st.step === 4 && selected.stage === "has_pin");
                    const isCurrent = st.step === currentStep && !(st.step === 4 && done);
                    return (
                      <div key={st.key} className="flex items-center gap-2.5 text-xs">
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold flex-none ${
                            done
                              ? "bg-win/25 text-win-soft"
                              : isCurrent
                              ? "bg-volt text-ink"
                              : "bg-snow/10 text-snow/45"
                          }`}
                        >
                          {done ? "✓" : st.step}
                        </span>
                        <div className="min-w-0">
                          <div className={isCurrent || done ? "font-semibold text-snow" : "text-snow/50"}>
                            {st.title.replace(/^\d+\s*·\s*/, "")}
                          </div>
                          <div className="text-[11px] text-snow/45">
                            {st.key === "mabar_coach"
                              ? `${selected.mabarCount} dari 3 mabar`
                              : st.key === "has_pin" && selected.pinName
                              ? selected.pinName
                              : st.subtitle}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Next Step Box */}
              <div className="rounded-card border border-volt/35 bg-volt/8 p-3 flex flex-col gap-1">
                <span className="text-[10px] font-bold tracking-wider text-volt uppercase">
                  Langkah berikutnya
                </span>
                <p className="text-xs text-snow/90 m-0 leading-relaxed">{selected.nextStep}</p>
              </div>

              {/* WhatsApp Manual Input */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">
                  Nomor WhatsApp
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    className={inputClass}
                    placeholder="0812-xxxx-xxxx"
                    value={currentWaValue}
                    onChange={(e) =>
                      setWaDraft((prev) => ({ ...prev, [selected.key]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="btn text-xs py-2 px-3 flex-none"
                    disabled={isPending}
                    onClick={handleSaveWa}
                  >
                    Simpan
                  </button>
                </div>
              </div>

              {/* Activity History */}
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Riwayat</div>
                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                  {selected.history.length === 0 ? (
                    <div className="text-xs text-snow/45">Belum ada riwayat aktivitas.</div>
                  ) : (
                    selected.history.map((h, i) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs">
                        <span className="text-snow/45 w-12 flex-none tabular-nums">
                          {h.date ? formatDateShortIndo(h.date) : "—"}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-snow/90">{h.title}</div>
                          <div className="text-[11px] text-snow/50">{h.sub}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Quick Note */}
                <form onSubmit={handleAddNote} className="flex items-center gap-2 mt-1">
                  <input
                    type="text"
                    className={inputClass}
                    placeholder="Tambah catatan follow-up..."
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn text-xs py-2 px-3 flex-none"
                    disabled={isPending || !noteDraft.trim()}
                  >
                    Catat
                  </button>
                </form>
              </div>

              {/* Bottom Action Buttons */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-snow/10">
                <button
                  type="button"
                  className="btn text-xs py-2.5"
                  disabled={!currentWaValue.trim() || isPending}
                  onClick={openWaModal}
                >
                  Kirim WA
                </button>
                {upcomingMabar ? (
                  <Link
                    href={`/admin/events/${upcomingMabar.id}?view=peserta`}
                    className="btn btn-volt text-xs py-2.5 text-center no-underline"
                  >
                    Undang Mabar {upcomingMabar.dateLabel}
                  </Link>
                ) : (
                  <Link href="/admin/events" className="btn btn-volt text-xs py-2.5 text-center no-underline">
                    Lihat Event
                  </Link>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal: + Tambah Lead */}
      {addLeadOpen && (
        <Modal title="Tambah lead baru" onClose={() => setAddLeadOpen(false)} width={440}>
          <form onSubmit={handleCreateLead} className="flex flex-col gap-3">
            <div>
              <label className="label">Nama</label>
              <input
                type="text"
                className={inputClass}
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
                placeholder="Nama pemain"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="label">Gender</label>
              <select
                className={inputClass}
                value={leadGender}
                onChange={(e) => setLeadGender(e.target.value as "M" | "F")}
              >
                <option value="M">Laki-laki (L)</option>
                <option value="F">Perempuan (P)</option>
              </select>
            </div>
            <div>
              <label className="label">No. WhatsApp (opsional)</label>
              <input
                type="tel"
                className={inputClass}
                value={leadWa}
                onChange={(e) => setLeadWa(e.target.value)}
                placeholder="0812-3456-7890"
              />
            </div>
            <div>
              <label className="label">Catatan awal (opsional)</label>
              <input
                type="text"
                className={inputClass}
                value={leadNotes}
                onChange={(e) => setLeadNotes(e.target.value)}
                placeholder="Kenalan dari IG / Reclub"
              />
            </div>
            <div className="flex items-center justify-end gap-2 mt-2">
              <button type="button" className="btn" onClick={() => setAddLeadOpen(false)}>
                Batal
              </button>
              <button type="submit" className="btn btn-volt" disabled={isPending || !leadName.trim()}>
                Simpan Lead
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Kirim WA via Kirimdev */}
      {waModalOpen && selected && (
        <Modal title={`Kirim WhatsApp ke ${selected.name}`} onClose={() => setWaModalOpen(false)} width={460}>
          <form onSubmit={handleSendWa} className="flex flex-col gap-3">
            <div className="text-xs text-snow/65">Tujuan: {currentWaValue}</div>
            <textarea
              rows={5}
              className={inputClass}
              value={waMessage}
              onChange={(e) => setWaMessage(e.target.value)}
              required
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="btn" onClick={() => setWaModalOpen(false)}>
                Batal
              </button>
              <button type="submit" className="btn btn-volt" disabled={isPending || !waMessage.trim()}>
                {isPending ? "Mengirim…" : "Kirim WA"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
        active
          ? "bg-volt text-ink"
          : "bg-ink-3 text-snow/75 hover:text-snow border border-snow/10"
      }`}
    >
      {children}
    </button>
  );
}
