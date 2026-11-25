"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { inputClass } from "@/components/ui/Field";
import { unwrap } from "@/lib/actionState";
import { reclubMeetUrl, RECLUB_STATUS_LABEL, similarPlayers } from "@/lib/reclub";
import { linkReclubToPlayerAction } from "@/app/admin/reclub/actions";
import {
  createPlayerFromEventReclubAction,
  linkEventReclubAction,
  resendEventInvitationAction,
  syncEventReclubAction,
  unlinkEventReclubAction,
} from "@/app/admin/events/reclub-actions";
import {
  InvitePlayersModal,
  type InviteEventOption,
  type InvitePlayerCandidate,
} from "./InvitePlayersModal";

export type PesertaRow = {
  key: string;
  name: string;
  source: "Reclub" | "Web" | "Undangan";
  status: "confirmed" | "waitlisted" | "invited" | "requested" | "maybe" | "other";
  playerId: string | null;
  playerName: string | null;
  reclubUserId: number | null;
  reclubUsername: string | null;
  reclubGender?: "M" | "F" | null;
  invitationId: string | null;
  invitationChannel: "wa" | "email" | null;
  invitationStatus: "sent" | "failed" | null;
  invitationTime: string | null;
  invitationError: string | null;
  note: string | null;
};

type FilterTab = "all" | "reclub" | "invited" | "unlinked";

type Props = {
  eventId: string;
  reclubCode: string | null;
  reclubAutoSync: boolean;
  reclubLastSyncedAt: string | null;
  quota: number | null;
  rows: PesertaRow[];
  webPlayers: { id: string; name: string; reclub_user_id: number | null }[];
  inviteEvents: InviteEventOption[];
  inviteCandidates: InvitePlayerCandidate[];
};

function formatRelativeSync(iso: string | null): string {
  if (!iso) return "Belum pernah disinkron";
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (diffMin < 1) return "Tersinkron baru saja";
  if (diffMin < 60) return `Tersinkron ${diffMin} menit lalu`;
  const diffHours = Math.round(diffMin / 60);
  return `Tersinkron ${diffHours} jam lalu`;
}

function formatClock(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function EventPesertaTab({
  eventId,
  reclubCode,
  reclubAutoSync,
  reclubLastSyncedAt,
  quota,
  rows,
  webPlayers,
  inviteEvents,
  inviteCandidates,
}: Props) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>("all");
  const [linkInput, setLinkInput] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [linkingRow, setLinkingRow] = useState<PesertaRow | null>(null);
  const [linkMode, setLinkMode] = useState<"existing" | "create">("existing");
  const [pickedPlayerId, setPickedPlayerId] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerGender, setNewPlayerGender] = useState<"M" | "F" | "">("");
  const [isPending, startTransition] = useTransition();

  const confirmedCount = rows.filter((r) => r.status === "confirmed").length;
  const waitlistCount = rows.filter((r) => r.status === "waitlisted").length;
  const invitedCount = rows.filter((r) => r.status === "invited").length;
  const requestCount = rows.filter((r) => r.status === "requested").length;

  const reclubRows = rows.filter((r) => r.source === "Reclub");
  const invitedRows = rows.filter((r) => r.source === "Undangan");
  const unlinkedRows = rows.filter((r) => r.reclubUserId != null && !r.playerId);

  const filteredRows = useMemo(() => {
    if (filter === "reclub") return reclubRows;
    if (filter === "invited") return invitedRows;
    if (filter === "unlinked") return unlinkedRows;
    return rows;
  }, [filter, rows, reclubRows, invitedRows, unlinkedRows]);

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

  const handleLinkEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkInput.trim()) return;
    run(async () => {
      const res = unwrap(await linkEventReclubAction(eventId, linkInput, true));
      setLinkInput("");
      return `Tertaut ke meet ${res.code} (${res.confirmedCount} confirmed).`;
    });
  };

  const handleSyncNow = () =>
    run(async () => {
      const res = unwrap(await syncEventReclubAction(eventId));
      const rosterNote = res.addedToRoster > 0 ? ` · ${res.addedToRoster} pemain masuk roster aktif` : "";
      return `Sinkron selesai: ${res.confirmedCount} peserta confirmed (${res.participantCount} total)${rosterNote}.`;
    });

  const handleUnlink = () =>
    run(async () => {
      unwrap(await unlinkEventReclubAction(eventId));
      return "Tautan Reclub dilepas.";
    });

  const handleResend = (invitationId: string) =>
    run(async () => {
      unwrap(await resendEventInvitationAction(invitationId));
      return "Undangan berhasil dikirim ulang.";
    });

  const handleLinkPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkingRow?.reclubUserId || !pickedPlayerId) return;
    run(async () => {
      unwrap(
        await linkReclubToPlayerAction({
          reclubUserId: linkingRow.reclubUserId!,
          playerId: pickedPlayerId,
          reclubName: linkingRow.name,
          reclubUsername: linkingRow.reclubUsername ?? undefined,
        }),
      );
      setLinkingRow(null);
      setPickedPlayerId("");
      return `${linkingRow.name} berhasil ditautkan.`;
    });
  };

  const handleCreateAndLinkPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkingRow?.reclubUserId || !newPlayerName.trim() || (newPlayerGender !== "M" && newPlayerGender !== "F")) {
      return;
    }
    run(async () => {
      const res = unwrap(
        await createPlayerFromEventReclubAction({
          eventId,
          reclubUserId: linkingRow.reclubUserId!,
          name: newPlayerName,
          username: linkingRow.reclubUsername,
          gender: newPlayerGender,
          isConfirmed: linkingRow.status === "confirmed",
        }),
      );
      setLinkingRow(null);
      return `${res.playerName} dibuat sebagai pemain baru & ditautkan${res.addedToRoster ? " (+ masuk roster aktif)" : ""}.`;
    });
  };

  const unlinkedWebPlayers = useMemo(
    () => webPlayers.filter((p) => p.reclub_user_id == null),
    [webPlayers],
  );

  const linkableOptions = useMemo(
    () => unlinkedWebPlayers.map((p) => ({ value: p.id, label: p.name })),
    [unlinkedWebPlayers],
  );

  const similarMatches = useMemo(() => {
    if (!linkingRow) return [];
    const cleanUser = (linkingRow.reclubUsername ?? "").replace(/[-_]\d+$/, "");
    return similarPlayers([linkingRow.name, cleanUser].filter(Boolean), unlinkedWebPlayers, 3);
  }, [linkingRow, unlinkedWebPlayers]);

  const remainingSlots = quota != null ? Math.max(0, quota - confirmedCount) : null;

  return (
    <div className="flex flex-col gap-4">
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

      {/* Reclub Sync Banner */}
      <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-4">
        {reclubCode ? (
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-card bg-ink-3 border border-snow/10 flex items-center justify-center font-display font-bold text-base text-snow">
                R
              </div>
              <div>
                <div className="text-sm font-semibold text-snow">
                  Reclub ·{" "}
                  <a
                    href={reclubMeetUrl(reclubCode)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-volt no-underline hover:underline"
                  >
                    reclub.co/m/{reclubCode}
                  </a>
                </div>
                <div className="text-xs text-snow/60 flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-win" />
                  <span>
                    {formatRelativeSync(reclubLastSyncedAt)}
                    {reclubAutoSync ? " · otomatis tiap 10 menit" : ""}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn btn-volt text-xs py-2 px-3.5"
                disabled={isPending}
                onClick={handleSyncNow}
              >
                {isPending ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Spinner label={null} /> Menyinkron…
                  </span>
                ) : (
                  "Sinkron sekarang"
                )}
              </button>
              <a
                href={reclubMeetUrl(reclubCode)}
                target="_blank"
                rel="noreferrer"
                className="btn text-xs py-2 px-3 no-underline"
              >
                Buka di Reclub ↗
              </a>
              <button
                type="button"
                className="text-xs text-snow/50 hover:text-coral-soft px-2 py-1 cursor-pointer"
                disabled={isPending}
                onClick={handleUnlink}
              >
                Lepas tautan
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLinkEvent} className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="text-sm font-semibold text-snow">Hubungkan event ini ke meet Reclub</div>
              <div className="text-xs text-snow/60">
                Tempel link atau kode meet Reclub agar peserta tersinkron otomatis ke halaman ini.
              </div>
            </div>
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <input
                type="text"
                className={inputClass}
                placeholder="https://reclub.co/m/D0DBRA atau D0DBRA"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
              />
              <button type="submit" className="btn btn-volt text-xs py-2.5 px-4 flex-none" disabled={isPending || !linkInput.trim()}>
                Hubungkan
              </button>
            </div>
          </form>
        )}

        {/* 4 Status Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-ink-3 border border-snow/8 rounded-card p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Confirmed</div>
            <div className="font-display font-bold text-2xl text-win-soft mt-1">
              {confirmedCount}
              {quota != null ? ` / ${quota}` : ""}
            </div>
            <div className="text-xs text-snow/55 mt-0.5">
              {remainingSlots != null
                ? remainingSlots > 0
                  ? `${remainingSlots} slot lagi`
                  : "Kuota penuh"
                : "Peserta terkonfirmasi"}
            </div>
          </div>
          <div className="bg-ink-3 border border-snow/8 rounded-card p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Waitlist</div>
            <div className="font-display font-bold text-2xl text-volt mt-1">{waitlistCount}</div>
            <div className="text-xs text-snow/55 mt-0.5">Naik otomatis kalau ada yang batal</div>
          </div>
          <div className="bg-ink-3 border border-snow/8 rounded-card p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Diundang</div>
            <div className="font-display font-bold text-2xl text-blue-300 mt-1">{invitedCount}</div>
            <div className="text-xs text-snow/55 mt-0.5">Belum jawab di Reclub / Undangan web</div>
          </div>
          <div className="bg-ink-3 border border-snow/8 rounded-card p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">Request</div>
            <div className="font-display font-bold text-2xl text-coral-soft mt-1">{requestCount}</div>
            <div className="text-xs text-snow/55 mt-0.5">Perlu disetujui di Reclub</div>
          </div>
        </div>
      </div>

      {/* Unified Participants Table */}
      <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display font-bold text-lg m-0 mr-2">Peserta</h2>
            <FilterPill active={filter === "all"} onClick={() => setFilter("all")}>
              Semua {rows.length}
            </FilterPill>
            <FilterPill active={filter === "reclub"} onClick={() => setFilter("reclub")}>
              Dari Reclub {reclubRows.length}
            </FilterPill>
            <FilterPill active={filter === "invited"} onClick={() => setFilter("invited")}>
              Undangan web {invitedRows.length}
            </FilterPill>
            <FilterPill active={filter === "unlinked"} onClick={() => setFilter("unlinked")}>
              Belum tertaut {unlinkedRows.length}
            </FilterPill>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-coral text-xs py-2 px-3.5"
              onClick={() => setInviteOpen(true)}
            >
              Undang peserta
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-snow/10 text-[11px] font-bold tracking-wider text-snow/50 uppercase">
                <th className="py-2.5 pr-3">Nama</th>
                <th className="py-2.5 px-3">Sumber</th>
                <th className="py-2.5 px-3">Status Reclub</th>
                <th className="py-2.5 px-3">Pemain di Web</th>
                <th className="py-2.5 pl-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-snow/6">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-snow/55">
                    Belum ada data peserta di filter ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => (
                  <tr key={r.key} className="hover:bg-snow/[0.02]">
                    <td className="py-3 pr-3 font-semibold text-snow">{r.name}</td>
                    <td className="py-3 px-3">
                      <Badge tone="faint">{r.source}</Badge>
                    </td>
                    <td className="py-3 px-3">
                      <StatusChip status={r.status} />
                    </td>
                    <td className="py-3 px-3">
                      {r.playerId && r.playerName ? (
                        <Link
                          href={`/admin/players?edit=${r.playerId}`}
                          className="text-xs font-semibold text-win-soft no-underline hover:underline"
                        >
                          ✓ {r.playerName}
                        </Link>
                      ) : r.reclubUserId != null ? (
                        <button
                          type="button"
                          className="text-xs font-semibold px-2.5 py-1 rounded-card border border-volt/45 text-volt hover:bg-volt/10 cursor-pointer"
                          onClick={() => {
                            setLinkingRow(r);
                            setLinkMode("existing");
                            setPickedPlayerId("");
                            setNewPlayerName(r.name);
                            setNewPlayerGender(r.reclubGender ?? "");
                          }}
                        >
                          Tautkan pemain
                        </button>
                      ) : (
                        <span className="text-xs text-snow/45">—</span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-xs text-snow/70">
                      {r.status === "requested" && reclubCode ? (
                        <a
                          href={reclubMeetUrl(reclubCode)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-volt font-semibold no-underline hover:underline"
                        >
                          Setujui di Reclub ↗
                        </a>
                      ) : r.invitationId ? (
                        r.invitationStatus === "failed" ? (
                          <div className="inline-flex items-center gap-2 flex-wrap">
                            <span className="text-coral-soft font-semibold">
                              {r.invitationChannel === "wa" ? "WA" : "Email"} gagal terkirim
                            </span>
                            <button
                              type="button"
                              className="btn text-[11px] py-0.5 px-2"
                              disabled={isPending}
                              onClick={() => handleResend(r.invitationId!)}
                            >
                              Kirim ulang
                            </button>
                          </div>
                        ) : (
                          <span>
                            {r.invitationChannel === "wa" ? "WA terkirim" : "Email terkirim"}
                            {r.invitationTime ? ` · ${formatClock(r.invitationTime)}` : ""}
                          </span>
                        )
                      ) : (
                        r.note ?? "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Undang Peserta */}
      {inviteOpen && (
        <InvitePlayersModal
          events={inviteEvents}
          defaultEventId={eventId}
          players={inviteCandidates}
          onClose={() => setInviteOpen(false)}
        />
      )}

      {/* Modal: Tautkan / Buat Pemain Baru */}
      {linkingRow && (
        <Modal
          title={`Tautkan ${linkingRow.name}`}
          onClose={() => setLinkingRow(null)}
          width={480}
        >
          <div className="flex flex-col gap-4">
            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-card bg-ink-3">
              <button
                type="button"
                onClick={() => setLinkMode("existing")}
                className={`py-2 px-3 rounded-tile text-xs font-bold border-none cursor-pointer ${
                  linkMode === "existing" ? "bg-volt text-indigo" : "bg-transparent text-snow/75"
                }`}
              >
                Tautkan pemain ada
              </button>
              <button
                type="button"
                onClick={() => setLinkMode("create")}
                className={`py-2 px-3 rounded-tile text-xs font-bold border-none cursor-pointer ${
                  linkMode === "create" ? "bg-volt text-indigo" : "bg-transparent text-snow/75"
                }`}
              >
                + Buat pemain baru
              </button>
            </div>

            {/* Similar Name Warning (Anti-Duplicate) */}
            {similarMatches.length > 0 && (
              <div className="rounded-card border border-volt/35 bg-volt/8 p-3 flex flex-col gap-2">
                <div className="text-xs font-bold text-volt">
                  ⚠ Mirip dengan pemain yang sudah ada — cek dulu biar tidak duplikat:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {similarMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setLinkMode("existing");
                        setPickedPlayerId(m.id);
                      }}
                      className={`text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                        pickedPlayerId === m.id && linkMode === "existing"
                          ? "bg-volt text-indigo border-volt font-bold"
                          : "bg-ink-3 text-snow border-snow/15 hover:border-volt/50"
                      }`}
                    >
                      Pilih: {m.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {linkMode === "existing" ? (
              <form onSubmit={handleLinkPlayer} className="flex flex-col gap-4">
                <p className="text-xs text-snow/65 m-0">
                  Pilih pemain yang sudah ada di web agar riwayat Reclub dan event webnya tersambung.
                </p>
                <SearchSelect
                  options={linkableOptions}
                  value={pickedPlayerId}
                  onChange={setPickedPlayerId}
                  placeholder="Cari nama pemain..."
                />
                <div className="flex items-center justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setLinkingRow(null)}>
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="btn btn-volt"
                    disabled={isPending || !pickedPlayerId}
                  >
                    {isPending ? "Menautkan…" : "Tautkan"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateAndLinkPlayer} className="flex flex-col gap-3">
                <p className="text-xs text-snow/65 m-0">
                  Buat profil baru di daftar pemain, salin foto Reclub, tautkan akunnya, dan langsung masukkan ke roster
                  jika event masih draft.
                </p>
                <div>
                  <label className="label">Nama pemain</label>
                  <input
                    type="text"
                    className={inputClass}
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="label">Gender (wajib)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewPlayerGender("M")}
                      className={`py-2 rounded-card text-xs font-bold border cursor-pointer ${
                        newPlayerGender === "M"
                          ? "bg-volt text-indigo border-volt"
                          : "bg-ink-3 text-snow/75 border-snow/15"
                      }`}
                    >
                      Laki-laki (L)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewPlayerGender("F")}
                      className={`py-2 rounded-card text-xs font-bold border cursor-pointer ${
                        newPlayerGender === "F"
                          ? "bg-volt text-indigo border-volt"
                          : "bg-ink-3 text-snow/75 border-snow/15"
                      }`}
                    >
                      Perempuan (P)
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 mt-1">
                  <button type="button" className="btn" onClick={() => setLinkingRow(null)}>
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="btn btn-volt"
                    disabled={isPending || !newPlayerName.trim() || !newPlayerGender}
                  >
                    {isPending ? "Membuat…" : "Buat & Tautkan"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: PesertaRow["status"] }) {
  if (status === "confirmed") return <Badge tone="win">Confirmed</Badge>;
  if (status === "waitlisted") return <Badge tone="volt">Waitlist</Badge>;
  if (status === "invited") return <Badge tone="blue">Diundang</Badge>;
  if (status === "requested") return <Badge tone="coral">Request</Badge>;
  return <Badge tone="faint">{RECLUB_STATUS_LABEL[status] ?? status}</Badge>;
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
      className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
        active
          ? "bg-volt text-ink-1"
          : "bg-ink-3 text-snow/75 hover:text-snow border border-snow/10"
      }`}
    >
      {children}
    </button>
  );
}
