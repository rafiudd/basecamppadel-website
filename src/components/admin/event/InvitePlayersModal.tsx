"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { inputClass } from "@/components/ui/Field";
import { unwrap } from "@/lib/actionState";
import { formatDateShortIndo, formatRupiah } from "@/lib/format";
import { reclubMeetUrl } from "@/lib/reclub";
import { inviteEventParticipantsAction } from "@/app/admin/events/reclub-actions";

export type InvitePlayerCandidate = {
  playerId: string | null;
  reclubUserId: number | null;
  name: string;
  photoUrl: string | null;
  whatsapp: string | null;
  email: string | null;
  pinName: string | null;
  nextPinName: string | null;
  coachingCount: number;
  mabarCount: number;
  lastPlayedDate: string | null; // YYYY-MM-DD
  daysSinceLast: number | null;
  avgScore: number | null;
  lastCoachName: string | null;
  lastCoachNote: string | null;
  alreadyStatus: "registered" | "invited" | null;
};

export type InviteEventOption = {
  id: string;
  title: string;
  dateLabel: string;
  timeRange: string;
  venueName: string;
  priceAmount: number;
  remainingSlots: number | null;
  reclubCode: string | null;
};

type QuickFilter = "all" | "frequent_coaching" | "inactive";

type Props = {
  events: InviteEventOption[];
  defaultEventId: string;
  players: InvitePlayerCandidate[];
  contextBadge?: string | null;
  onClose: () => void;
};

function buildDefaultMessage(ev: InviteEventOption | undefined): string {
  if (!ev) return "Halo {nama}!\n\nKamu diundang ke event padel Basecamp Padel.\n\n— Basecamp Padel";
  const lines = [
    "Halo {nama}!",
    "",
    `Kamu diundang ke ${ev.title}.`,
    ev.dateLabel ? `Kapan: ${ev.dateLabel}${ev.timeRange ? ` · ${ev.timeRange}` : ""}` : null,
    ev.venueName ? `Di: ${ev.venueName}` : null,
    ev.priceAmount > 0 ? `Biaya: ${formatRupiah(ev.priceAmount)}` : null,
    "",
    ev.reclubCode
      ? `Daftar lewat Reclub ya${ev.remainingSlots != null ? `, slot tinggal ${ev.remainingSlots}` : ""}:\n${reclubMeetUrl(ev.reclubCode)}`
      : null,
    "",
    "— Basecamp Padel",
  ].filter((x) => x !== null);
  return lines.join("\n");
}

export function InvitePlayersModal({ events, defaultEventId, players, contextBadge, onClose }: Props) {
  const router = useRouter();
  const [eventId, setEventId] = useState(defaultEventId || events[0]?.id || "");
  const selectedEvent = useMemo(() => events.find((e) => e.id === eventId) ?? events[0], [events, eventId]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<QuickFilter>("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [useWa, setUseWa] = useState(true);
  const [useEmail, setUseEmail] = useState(false);
  const [message, setMessage] = useState(() => buildDefaultMessage(events.find((e) => e.id === defaultEventId) ?? events[0]));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const playerKey = (p: InvitePlayerCandidate) =>
    p.playerId ? `p:${p.playerId}` : `r:${p.reclubUserId ?? p.name}`;

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (filter === "frequent_coaching" && p.coachingCount < 3) return false;
      if (filter === "inactive" && (p.daysSinceLast == null || p.daysSinceLast < 14)) return false;
      return true;
    });
  }, [players, query, filter]);

  const toggleSelect = (p: InvitePlayerCandidate) => {
    if (p.alreadyStatus) return;
    const k = playerKey(p);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const handleEventChange = (nextId: string) => {
    setEventId(nextId);
    const ev = events.find((e) => e.id === nextId);
    setMessage(buildDefaultMessage(ev));
  };

  const handleSend = () => {
    setErrorMsg(null);
    const channels: ("wa" | "email")[] = [];
    if (useWa) channels.push("wa");
    if (useEmail) channels.push("email");
    if (!channels.length) {
      setErrorMsg("Pilih minimal satu channel pengiriman (WhatsApp atau Email).");
      return;
    }
    const recipients = players.filter((p) => !p.alreadyStatus && selectedKeys.has(playerKey(p)));
    if (!recipients.length) {
      setErrorMsg("Pilih minimal satu pemain.");
      return;
    }

    startTransition(async () => {
      try {
        unwrap(
          await inviteEventParticipantsAction({
            eventId: selectedEvent?.id ?? eventId,
            channels,
            messageTemplate: message,
            recipients: recipients.map((r) => ({
              playerId: r.playerId,
              reclubUserId: r.reclubUserId,
              name: r.name,
              whatsapp: r.whatsapp,
              email: r.email,
            })),
          }),
        );
        router.refresh();
        onClose();
      } catch (e: unknown) {
        setErrorMsg(e instanceof Error ? e.message : "Gagal mengirim undangan.");
      }
    });
  };

  const channelSummary = [useWa && "WhatsApp", useEmail && "Email"].filter(Boolean).join(" & ");

  return (
    <Modal title="Undang peserta" onClose={onClose} width={860} closeOnBackdropClick={false}>
      <div className="flex flex-col gap-4">
        {/* Event Selector Row */}
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Ke Event</span>
          <select
            className={`${inputClass} max-w-md`}
            value={eventId}
            onChange={(e) => handleEventChange(e.target.value)}
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
                {ev.dateLabel ? ` · ${ev.dateLabel}` : ""}
                {ev.remainingSlots != null ? ` · sisa ${ev.remainingSlots} slot` : ""}
              </option>
            ))}
          </select>
          {contextBadge && <Badge tone="faint">{contextBadge}</Badge>}
        </div>

        {errorMsg && (
          <div className="rounded-card px-3 py-2 text-xs bg-loss/15 border border-loss/30 text-coral-soft">
            {errorMsg}
          </div>
        )}

        {/* Two Columns */}
        <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
          {/* Left: Player Picker */}
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Pilih Pemain</div>
            <input
              type="search"
              className={inputClass}
              placeholder="Cari nama pemain..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              <FilterPill active={filter === "all"} onClick={() => setFilter("all")}>
                Semua level
              </FilterPill>
              <FilterPill active={filter === "frequent_coaching"} onClick={() => setFilter("frequent_coaching")}>
                Sering coaching
              </FilterPill>
              <FilterPill active={filter === "inactive"} onClick={() => setFilter("inactive")}>
                Lama tidak ikut
              </FilterPill>
            </div>

            <div className="flex flex-col gap-1.5 max-h-[340px] overflow-y-auto pr-1">
              {filteredPlayers.length === 0 ? (
                <div className="py-8 text-center text-xs text-snow/50">Tidak ada pemain yang cocok.</div>
              ) : (
                filteredPlayers.map((p) => {
                  const key = playerKey(p);
                  const checked = selectedKeys.has(key);
                  const expanded = expandedKey === key;
                  const disabled = !!p.alreadyStatus;

                  return (
                    <div
                      key={key}
                      className={`rounded-card border p-2.5 transition-colors ${
                        disabled
                          ? "bg-ink-3/30 border-snow/6 opacity-60"
                          : checked
                          ? "bg-ink-3 border-volt/50"
                          : "bg-ink-3/60 border-snow/10 hover:border-snow/20"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          className="mt-1.5 accent-volt cursor-pointer"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleSelect(p)}
                        />
                        <Avatar name={p.name} photoUrl={p.photoUrl} size={30} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              className="text-left text-sm font-semibold text-snow hover:text-volt cursor-pointer truncate flex items-center gap-1.5"
                              onClick={() => setExpandedKey(expanded ? null : key)}
                            >
                              <span className="truncate">{p.name}</span>
                              {p.pinName && <Badge tone="volt">{p.pinName}</Badge>}
                            </button>
                            {p.alreadyStatus && (
                              <span className="text-[11px] text-snow/55 flex-none">
                                {p.alreadyStatus === "registered" ? "Sudah terdaftar" : "Sudah diundang"}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-snow/55 mt-0.5">
                            {[
                              `${p.coachingCount}× coaching`,
                              `${p.mabarCount}× mabar`,
                              p.lastPlayedDate ? `Terakhir ${formatDateShortIndo(p.lastPlayedDate)}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>

                          {expanded && (
                            <div className="mt-2.5 pt-2.5 border-t border-snow/10 flex flex-col gap-2 text-xs">
                              <div className="grid grid-cols-3 gap-2">
                                <div>
                                  <div className="text-[10px] text-snow/45 uppercase font-bold">Rata-rata Nilai</div>
                                  <div className="font-display font-bold text-sm text-snow">
                                    {p.avgScore != null ? `${p.avgScore.toFixed(1).replace(".", ",")} / 5` : "—"}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-snow/45 uppercase font-bold">Menuju Pin</div>
                                  <div className="font-semibold text-blue-300">{p.nextPinName ?? "—"}</div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-snow/45 uppercase font-bold">Coach</div>
                                  <div className="text-snow/80 truncate">{p.lastCoachName ?? "—"}</div>
                                </div>
                              </div>
                              {p.lastCoachNote && (
                                <div className="text-snow/70 italic">“{p.lastCoachNote}”</div>
                              )}
                              {p.playerId && (
                                <Link
                                  href={`/admin/players?edit=${p.playerId}`}
                                  className="text-volt font-semibold no-underline hover:underline w-fit"
                                >
                                  Lihat profil lengkap →
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Channel & Message */}
          <div className="flex flex-col gap-3">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Kirim Lewat</div>
            <div className="grid grid-cols-2 gap-2">
              <label
                className={`flex items-center gap-2 rounded-card border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                  useWa ? "border-volt bg-volt/10 text-snow" : "border-snow/10 bg-ink-3 text-snow/70"
                }`}
              >
                <input
                  type="checkbox"
                  className="accent-volt"
                  checked={useWa}
                  onChange={(e) => setUseWa(e.target.checked)}
                />
                WhatsApp
              </label>
              <label
                className={`flex items-center gap-2 rounded-card border px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                  useEmail ? "border-volt bg-volt/10 text-snow" : "border-snow/10 bg-ink-3 text-snow/70"
                }`}
              >
                <input
                  type="checkbox"
                  className="accent-volt"
                  checked={useEmail}
                  onChange={(e) => setUseEmail(e.target.checked)}
                />
                Email
              </label>
            </div>

            <div className="flex flex-col gap-1.5 flex-1">
              <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Pesan</div>
              <textarea
                rows={10}
                className={`${inputClass} font-sans text-xs leading-relaxed`}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              <span className="text-[11px] text-snow/45">
                {"{nama}"} diganti otomatis dengan nama tiap pemain. Link Reclub selalu ditambahkan.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-snow/10 flex-wrap">
          <div className="text-xs text-snow/65">
            <strong>{selectedKeys.size} pemain</strong> dipilih
            {channelSummary ? ` · dikirim via ${channelSummary}` : ""}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-ghost" onClick={onClose} disabled={isPending}>
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isPending || selectedKeys.size === 0 || (!useWa && !useEmail)}
              onClick={handleSend}
            >
              {isPending ? "Mengirim…" : `Kirim undangan (${selectedKeys.size})`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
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
      className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
        active ? "bg-volt text-ink-1" : "bg-ink-3 text-snow/75 border border-snow/10"
      }`}
    >
      {children}
    </button>
  );
}
