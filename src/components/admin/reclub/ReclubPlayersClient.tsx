"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";
import { inputClass } from "@/components/ui/Field";
import { unwrap } from "@/lib/actionState";
import { formatDateShortIndo } from "@/lib/format";
import type { ReclubPlayerSummary, ReclubSimilarPair, WebPlayerCandidate } from "@/lib/reclubArchive";
import {
  backfillReclubMeetAction,
  dismissReclubMatchAction,
  linkReclubToPlayerAction,
  promoteReclubUsersToPlayersAction,
  syncReclubClubAction,
} from "@/app/admin/reclub/actions";

type TabKey = "linked" | "similar" | "new" | "web_only";

type Props = {
  clubSlug: string;
  meetsCount: number;
  lastSyncedAt: string | null;
  stats: {
    totalUnique: number;
    linkedCount: number;
    linkedPct: number;
    newNotInWebCount: number;
    retention30Pct: number;
  };
  profiles: ReclubPlayerSummary[];
  players: WebPlayerCandidate[];
  similarPairs: ReclubSimilarPair[];
};

function formatSyncClock(iso: string | null): string {
  if (!iso) return "belum pernah dicek";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "baru saja";
  const hhmm = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `dicek ${hhmm}`;
}

export function ReclubPlayersClient({
  clubSlug,
  meetsCount,
  lastSyncedAt,
  stats,
  profiles,
  players,
  similarPairs,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("new");
  const [query, setQuery] = useState("");
  const [showAllSimilar, setShowAllSimilar] = useState(false);
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [backfillLink, setBackfillLink] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const playerByReclubId = useMemo(() => {
    const m = new Map<number, WebPlayerCandidate>();
    for (const p of players) {
      if (p.reclub_user_id != null) m.set(p.reclub_user_id, p);
    }
    return m;
  }, [players]);

  const similarByReclubId = useMemo(() => {
    const m = new Map<number, ReclubSimilarPair>();
    for (const s of similarPairs) m.set(s.reclub.reclubUserId, s);
    return m;
  }, [similarPairs]);

  const linkedProfiles = useMemo(
    () => profiles.filter((r) => playerByReclubId.has(r.reclubUserId)),
    [profiles, playerByReclubId],
  );

  const newProfiles = useMemo(
    () => profiles.filter((r) => !playerByReclubId.has(r.reclubUserId) && !similarByReclubId.has(r.reclubUserId)),
    [profiles, playerByReclubId, similarByReclubId],
  );

  const webOnlyPlayers = useMemo(
    () => players.filter((p) => p.reclub_user_id == null),
    [players],
  );

  const q = query.trim().toLowerCase();
  const matchesQuery = (r: ReclubPlayerSummary) =>
    !q || r.name.toLowerCase().includes(q) || r.username.toLowerCase().includes(q);

  const filteredRows = useMemo(() => {
    if (tab === "linked") return linkedProfiles.filter(matchesQuery);
    if (tab === "new") return newProfiles.filter(matchesQuery);
    if (tab === "similar") return similarPairs.map((s) => s.reclub).filter(matchesQuery);
    return [];
  }, [tab, linkedProfiles, newProfiles, similarPairs, q]);

  const filteredWebOnly = useMemo(
    () => webOnlyPlayers.filter((p) => !q || p.name.toLowerCase().includes(q)),
    [webOnlyPlayers, q],
  );

  const runAction = (key: string, fn: () => Promise<string>) => {
    setNotice(null);
    setBusyKey(key);
    startTransition(async () => {
      try {
        const msg = await fn();
        setNotice({ tone: "ok", text: msg });
        router.refresh();
      } catch (e: unknown) {
        setNotice({ tone: "err", text: e instanceof Error ? e.message : "Terjadi kesalahan." });
      } finally {
        setBusyKey(null);
      }
    });
  };

  const handleSyncClub = () =>
    runAction("sync-club", async () => {
      const res = unwrap(await syncReclubClubAction());
      if (res.errors.length > 0) {
        return `Sinkron selesai: ${res.syncedMeets}/${res.totalMeets} meet berhasil (${res.errors.length} gagal).`;
      }
      return `Berhasil menyinkronkan ${res.syncedMeets} meet dari Reclub.`;
    });

  const handleBackfill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!backfillLink.trim()) return;
    runAction("backfill", async () => {
      const res = unwrap(await backfillReclubMeetAction(backfillLink));
      setBackfillLink("");
      setBackfillOpen(false);
      return `Meet ${res.code} (${res.name}) tersimpan — ${res.confirmedCount} peserta confirmed.`;
    });
  };

  const handleLinkPair = (pair: ReclubSimilarPair) =>
    runAction(`link:${pair.reclub.reclubUserId}`, async () => {
      unwrap(
        await linkReclubToPlayerAction({
          reclubUserId: pair.reclub.reclubUserId,
          playerId: pair.player.id,
          reclubName: pair.reclub.name,
          reclubUsername: pair.reclub.username,
        }),
      );
      return `${pair.reclub.name} ditautkan ke ${pair.player.name}.`;
    });

  const handleDismissPair = (pair: ReclubSimilarPair) =>
    runAction(`dismiss:${pair.reclub.reclubUserId}`, async () => {
      unwrap(await dismissReclubMatchAction(pair.reclub.reclubUserId, pair.player.id));
      return `${pair.reclub.name} dan ${pair.player.name} ditandai berbeda.`;
    });

  const handlePromoteOne = (r: ReclubPlayerSummary) =>
    runAction(`promote:${r.reclubUserId}`, async () => {
      const res = unwrap(
        await promoteReclubUsersToPlayersAction([
          { reclubUserId: r.reclubUserId, name: r.name, username: r.username, gender: r.gender },
        ]),
      );
      return res.createdCount > 0 ? `${r.name} ditambahkan ke Pemain & CRM.` : `${r.name} sudah tertaut.`;
    });

  const handlePromoteBulk = () => {
    const targets = filteredRows;
    if (!targets.length) return;
    runAction("promote-bulk", async () => {
      const res = unwrap(
        await promoteReclubUsersToPlayersAction(
          targets.map((r) => ({
            reclubUserId: r.reclubUserId,
            name: r.name,
            username: r.username,
            gender: r.gender,
          })),
        ),
      );
      return `${res.createdCount} pemain baru berhasil ditambahkan ke Pemain & CRM.`;
    });
  };

  const visibleSimilar = showAllSimilar ? similarPairs : similarPairs.slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display font-bold text-page leading-heading m-0">Pemain Reclub</h1>
          <div className="flex items-center gap-2 text-sm text-snow/70 flex-wrap">
            <span className="inline-block w-2 h-2 rounded-full bg-win" />
            <span>
              Klub @{clubSlug} · {meetsCount} meet tersimpan · {formatSyncClock(lastSyncedAt)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setBackfillOpen(true)}
            disabled={isPending}
          >
            Tempel link meet lama
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSyncClub}
            disabled={isPending}
          >
            {busyKey === "sync-club" ? (
              <span className="inline-flex items-center gap-2">
                <Spinner label={null} /> Menyinkron…
              </span>
            ) : (
              "Sinkron klub sekarang"
            )}
          </button>
        </div>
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

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="PEMAIN UNIK DI RECLUB"
          value={stats.totalUnique}
          sub="Dari semua meet klub"
          tone="snow"
        />
        <StatCard
          label="TERTAUT KE WEB"
          value={stats.linkedCount}
          sub={`${stats.linkedPct}% sudah punya profil`}
          tone="win"
        />
        <StatCard
          label="BARU, BELUM DI WEB"
          value={stats.newNotInWebCount}
          sub="Siap masuk CRM"
          tone="volt"
        />
        <StatCard
          label="BALIK LAGI ≤30 HARI"
          value={`${stats.retention30Pct}%`}
          sub="Dari yang ikut pertama kali"
          tone="snow"
        />
      </div>

      {/* Similar / Deduplication Box */}
      {similarPairs.length > 0 && (
        <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-display font-bold text-base m-0">
                Mungkin orang yang sama · {similarPairs.length}
              </h2>
              <p className="text-xs text-snow/60 m-0 mt-0.5">
                Nama mirip antara akun Reclub dan pemain di web. Tautkan supaya riwayatnya jadi satu.
              </p>
            </div>
            {similarPairs.length > 4 && (
              <button
                type="button"
                className="text-xs font-semibold text-volt hover:underline"
                onClick={() => setShowAllSimilar((v) => !v)}
              >
                {showAllSimilar ? "Tampilkan ringkas" : "Lihat semua →"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleSimilar.map((pair) => {
              const rowBusy =
                busyKey === `link:${pair.reclub.reclubUserId}` ||
                busyKey === `dismiss:${pair.reclub.reclubUserId}`;
              return (
                <div
                  key={`${pair.reclub.reclubUserId}:${pair.player.id}`}
                  className="bg-ink-3 border border-snow/10 rounded-card p-3 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={pair.reclub.name} photoUrl={pair.reclub.imageUrl} size={34} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{pair.reclub.name}</div>
                        <div className="text-xs text-snow/55 truncate">
                          Reclub {pair.reclub.username ? `@${pair.reclub.username}` : `#${pair.reclub.reclubUserId}`}
                        </div>
                      </div>
                    </div>

                    <span className="text-xs text-snow/40 flex-none">↔</span>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={pair.player.name} photoUrl={pair.player.photo_url} size={34} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{pair.player.name}</div>
                        <div className="text-xs text-snow/55 truncate">
                          Pemain web · {pair.player.points ?? 0} pts
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-primary text-xs py-1.5 px-3"
                      disabled={isPending}
                      onClick={() => handleLinkPair(pair)}
                    >
                      {rowBusy ? "Memproses…" : "Orang yang sama"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-xs py-1.5 px-3"
                      disabled={isPending}
                      onClick={() => handleDismissPair(pair)}
                    >
                      Beda orang
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabs + Search + Table */}
      <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <TabPill active={tab === "linked"} onClick={() => setTab("linked")}>
              Tertaut <span className="opacity-70">{linkedProfiles.length}</span>
            </TabPill>
            <TabPill active={tab === "similar"} onClick={() => setTab("similar")}>
              Mirip <span className="opacity-70">{similarPairs.length}</span>
            </TabPill>
            <TabPill active={tab === "new"} onClick={() => setTab("new")}>
              Baru dari Reclub <span className="opacity-70">{newProfiles.length}</span>
            </TabPill>
            <TabPill active={tab === "web_only"} onClick={() => setTab("web_only")}>
              Hanya di web <span className="opacity-70">{webOnlyPlayers.length}</span>
            </TabPill>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <input
            type="search"
            className={`${inputClass} max-w-sm`}
            placeholder="Cari nama atau @username..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {tab === "new" && filteredRows.length > 0 && (
            <button
              type="button"
              className="btn-ghost border border-volt/40 text-volt hover:bg-volt/10 text-sm"
              disabled={isPending}
              onClick={handlePromoteBulk}
            >
              {busyKey === "promote-bulk"
                ? "Memasukkan…"
                : `Masukkan ${filteredRows.length} ke CRM`}
            </button>
          )}
        </div>

        {tab !== "web_only" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-snow/10 text-[11px] font-bold tracking-wider text-snow/50 uppercase">
                  <th className="py-2.5 pr-3">Pemain Reclub</th>
                  <th className="py-2.5 px-3">L/P</th>
                  <th className="py-2.5 px-3">Pertama Ikut</th>
                  <th className="py-2.5 px-3">Terakhir Ikut</th>
                  <th className="py-2.5 px-3">Ikut</th>
                  <th className="py-2.5 px-3">Event Terakhir</th>
                  <th className="py-2.5 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-snow/6">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-snow/55">
                      {meetsCount === 0
                        ? 'Belum ada meet tersimpan. Klik "Sinkron klub sekarang" atau tempel link meet.'
                        : "Tidak ada data yang cocok."}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => {
                    const linkedPlayer = playerByReclubId.get(r.reclubUserId);
                    const simPair = similarByReclubId.get(r.reclubUserId);
                    return (
                      <tr key={r.reclubUserId} className="hover:bg-snow/[0.02]">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={r.name} photoUrl={r.imageUrl} size={34} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-snow">{r.name}</span>
                                {r.daysSinceLast >= 21 && (
                                  <Badge tone="coral">{r.daysSinceLast} hari tidak ikut</Badge>
                                )}
                              </div>
                              <div className="text-xs text-snow/50">
                                {r.username ? `@${r.username}` : `#${r.reclubUserId}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-snow/75">
                          {r.gender === "M" ? "L" : r.gender === "F" ? "P" : "—"}
                        </td>
                        <td className="py-3 px-3 text-snow/75 whitespace-nowrap">
                          {formatDateShortIndo(r.firstMeetDate)}
                        </td>
                        <td className="py-3 px-3 text-snow/75 whitespace-nowrap">
                          {formatDateShortIndo(r.lastMeetDate)}
                        </td>
                        <td className="py-3 px-3 font-semibold">{r.meetCount}×</td>
                        <td className="py-3 px-3 text-snow/75 max-w-[260px] truncate" title={r.lastMeetName}>
                          {r.lastMeetName}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          {tab === "new" && (
                            <button
                              type="button"
                              className="btn-ghost border border-volt/35 text-volt hover:bg-volt/10 text-xs py-1.5 px-3"
                              disabled={isPending}
                              onClick={() => handlePromoteOne(r)}
                            >
                              {busyKey === `promote:${r.reclubUserId}` ? "Menambahkan…" : "Jadikan pemain + CRM"}
                            </button>
                          )}
                          {tab === "linked" && linkedPlayer && (
                            <Link
                              href={`/admin/players?edit=${linkedPlayer.id}`}
                              className="text-xs font-semibold text-win-soft hover:underline no-underline"
                            >
                              ✓ {linkedPlayer.name}
                            </Link>
                          )}
                          {tab === "similar" && simPair && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                className="btn-primary text-xs py-1 px-2.5"
                                disabled={isPending}
                                onClick={() => handleLinkPair(simPair)}
                              >
                                Sama
                              </button>
                              <button
                                type="button"
                                className="btn-ghost text-xs py-1 px-2.5"
                                disabled={isPending}
                                onClick={() => handleDismissPair(simPair)}
                              >
                                Beda
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-snow/10 text-[11px] font-bold tracking-wider text-snow/50 uppercase">
                  <th className="py-2.5 pr-3">Pemain Web</th>
                  <th className="py-2.5 px-3">L/P</th>
                  <th className="py-2.5 px-3">Poin</th>
                  <th className="py-2.5 px-3">W / L</th>
                  <th className="py-2.5 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-snow/6">
                {filteredWebOnly.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-snow/55">
                      Tidak ada pemain yang hanya di web.
                    </td>
                  </tr>
                ) : (
                  filteredWebOnly.map((p) => (
                    <tr key={p.id} className="hover:bg-snow/[0.02]">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={p.name} photoUrl={p.photo_url} size={32} />
                          <span className="font-semibold text-snow">{p.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-snow/75">{p.gender === "F" ? "P" : "L"}</td>
                      <td className="py-3 px-3 text-snow/80">{p.points ?? 0}</td>
                      <td className="py-3 px-3 text-snow/65">
                        {p.wins ?? 0} / {p.losses ?? 0}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Link
                          href={`/admin/players?edit=${p.id}`}
                          className="text-xs font-semibold text-volt hover:underline no-underline"
                        >
                          Edit profil →
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-snow/45 m-0">
          Reclub tidak membagikan nomor HP atau email. Kontak dilengkapi di CRM.
        </p>
      </div>

      {/* Backfill Past Meet Modal */}
      {backfillOpen && (
        <Modal title="Tempel link meet lama" onClose={() => setBackfillOpen(false)} width={480}>
          <form onSubmit={handleBackfill} className="flex flex-col gap-4">
            <p className="text-sm text-snow/70 m-0">
              Halaman klub Reclub hanya menampilkan meet mendatang. Tempel link atau kode meet yang sudah lewat
              untuk menarik riwayat pesertanya ke arsip.
            </p>
            <input
              type="text"
              className={inputClass}
              placeholder="https://reclub.co/m/D0DBRA atau D0DBRA"
              value={backfillLink}
              onChange={(e) => setBackfillLink(e.target.value)}
              autoFocus
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setBackfillOpen(false)}
                disabled={isPending}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={isPending || !backfillLink.trim()}
              >
                {busyKey === "backfill" ? "Mengambil…" : "Simpan ke arsip"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string | number;
  sub: string;
  tone: "snow" | "win" | "volt";
}) {
  const valueClass =
    tone === "win" ? "text-win-soft" : tone === "volt" ? "text-volt" : "text-snow";
  return (
    <div className="bg-ink-2 border border-snow/10 rounded-card p-4 flex flex-col gap-1">
      <span className="text-[11px] font-bold tracking-wider text-snow/50 uppercase">{label}</span>
      <span className={`font-display font-bold text-2xl leading-tight ${valueClass}`}>{value}</span>
      <span className="text-xs text-snow/55">{sub}</span>
    </div>
  );
}

function TabPill({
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
      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
        active
          ? "bg-volt text-ink-1"
          : "bg-ink-3 text-snow/75 hover:text-snow border border-snow/10"
      }`}
    >
      {children}
    </button>
  );
}
