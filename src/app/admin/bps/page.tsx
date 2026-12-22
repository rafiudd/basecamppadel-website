import Link from "next/link";
import { BPS } from "@/content/bps2027";
import { categoryLabel, editionByKey, editionsLabel, pairLabel, rupiah } from "@/lib/bps";
import { HOLDS_SLOT, listRegistrations, type BpsRegistrationRow, type BpsStatus } from "@/lib/server/bps";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { StatusButtons } from "@/components/admin/bps/StatusButtons";

export const metadata = { title: "Basecamp Padel Series 2027 — Admin" };

const STATUS: Record<BpsStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "volt" },
  verified: { label: "Terverifikasi", tone: "win" },
  rejected: { label: "Ditolak", tone: "faint" },
};

const modelLabel = (k: string) => BPS.jersey.models.find((m) => m.key === k)?.label ?? k;
const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

type Search = { edition?: string; category?: string; status?: string; q?: string };

const withParams = (sp: Search, patch: Partial<Search>) => {
  const q = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]).toString();
  return `/admin/bps${q ? `?${q}` : ""}`;
};

/** One compact row: status tabs (with counts), edition/category selects, search. */
function Filters({ sp, all }: { sp: Search; all: BpsRegistrationRow[] }) {
  const sel = "rounded-tile border border-snow/15 bg-ink-2 px-2.5 py-1.5 text-sm text-snow";
  const tabs: { key: string; label: string; n: number }[] = [
    { key: "", label: "Semua", n: all.length },
    ...(Object.keys(STATUS) as BpsStatus[]).map((k) => ({ key: k, label: STATUS[k].label, n: all.filter((r) => r.status === k).length })),
  ];
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <nav className="flex flex-wrap gap-1" aria-label="Filter status">
        {tabs.map((t) => {
          const on = (sp.status ?? "") === t.key;
          return (
            <Link
              key={t.key || "all"}
              href={withParams(sp, { status: t.key || undefined })}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold no-underline ${on ? "bg-snow text-ink" : "bg-ink-3 text-snow/70 hover:text-snow"}`}
              aria-current={on ? "page" : undefined}
            >
              {t.label} <span className={on ? "text-ink/55" : "text-snow/40"}>{t.n}</span>
            </Link>
          );
        })}
      </nav>
      <form className="flex flex-1 flex-wrap gap-1.5" action="/admin/bps">
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <select name="edition" defaultValue={sp.edition ?? ""} className={sel} aria-label="Edisi">
          <option value="">Semua edisi</option>
          {BPS.editions.map((e) => (
            <option key={e.key} value={e.key}>{e.label}</option>
          ))}
        </select>
        <select name="category" defaultValue={sp.category ?? ""} className={sel} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {BPS.categories.map((c) => (
            <option key={c.key} value={c.key}>{c.short}</option>
          ))}
        </select>
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Cari kode, nama, WA, IG" className={`${sel} min-w-[160px] flex-1`} />
        <button className="btn btn-coral !py-1.5">Cari</button>
        {(sp.edition || sp.category || sp.status || sp.q) && (
          <Link href="/admin/bps" className="btn !py-1.5 no-underline">Reset</Link>
        )}
      </form>
    </div>
  );
}

/** One strip of small tiles: slots per edition × category (only editions that are open or already have pairs), then money. */
function QuotaSummary({ all }: { all: BpsRegistrationRow[] }) {
  const holding = all.filter((r) => HOLDS_SLOT.includes(r.status));
  const count = (e: string, c: string, s?: BpsStatus) => holding.filter((r) => r.editions.includes(e as never) && r.category === c && (!s || r.status === s)).length;
  const verifiedMoney = all.filter((r) => r.status === "verified").reduce((s, r) => s + r.amount, 0);
  const pending = all.filter((r) => r.status === "pending");
  const pendingMoney = pending.reduce((s, r) => s + r.amount, 0);
  const shown = BPS.editions.filter((e) => e.status === "open" || holding.some((r) => r.editions.includes(e.key)));
  const hidden = BPS.editions.filter((e) => !shown.includes(e));
  const tile = "min-w-[120px] flex-1 rounded-tile bg-ink-2 px-3 py-2";
  return (
    <div className="rounded-card bg-ink-3 p-2">
      <div className="flex flex-wrap gap-2">
        {shown.flatMap((e) =>
          BPS.categories.map((c) => {
            const n = count(e.key, c.key);
            const full = n >= e.quota;
            return (
              <div key={`${e.key}-${c.key}`} className={tile}>
                <div className="text-2xs uppercase tracking-table text-snow/55">{e.label.replace(" · Grand Final", "")} · {c.short}</div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`font-display text-lg font-bold ${full ? "text-coral-soft" : "text-snow"}`}>{n}/{e.quota}</span>
                  <span className="text-xs text-snow/50">{count(e.key, c.key, "verified")} ✓</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-snow/10">
                  <div className={`h-full ${full ? "bg-coral" : "bg-win"}`} style={{ width: `${Math.min(100, (n / e.quota) * 100)}%` }} />
                </div>
              </div>
            );
          }),
        )}
        <div className={tile}>
          <div className="text-2xs uppercase tracking-table text-snow/55">Terverifikasi</div>
          <div className="font-display text-lg font-bold text-win-soft">{rupiah(verifiedMoney)}</div>
        </div>
        <div className={tile}>
          <div className="text-2xs uppercase tracking-table text-snow/55">Menunggu cek · {pending.length}</div>
          <div className="font-display text-lg font-bold text-volt">{rupiah(pendingMoney)}</div>
        </div>
      </div>
      {hidden.length > 0 && <p className="px-1 pt-1.5 text-xs text-snow/40">Belum dibuka: {hidden.map((e) => e.label.replace(" · Grand Final", "")).join(", ")}.</p>}
    </div>
  );
}

/** Jersey order list per edition: model × size, counting pending + verified pairs. */
function JerseyRecap({ all, edition }: { all: BpsRegistrationRow[]; edition?: string }) {
  const editions = edition ? BPS.editions.filter((e) => e.key === edition) : BPS.editions;
  const holding = all.filter((r) => HOLDS_SLOT.includes(r.status));
  return (
    <details className="rounded-card bg-ink-3 px-4 py-2.5">
      <summary className="cursor-pointer text-sm font-semibold text-snow">Rekap jersey (untuk order produksi)</summary>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {editions.map((e) => {
          const players = holding.filter((r) => r.editions.includes(e.key)).flatMap((r) => r.players.map((p) => ({ ...p, category: r.category })));
          if (!players.length) return null;
          const models = [...new Set(players.map((p) => p.jersey_model))];
          return (
            <div key={e.key} className="overflow-x-auto">
              <div className="mb-2 font-semibold text-snow">{e.label} · {players.length} jersey</div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-snow/55">
                    <th className="pb-1 pr-2 font-semibold">Model</th>
                    {BPS.jersey.sizes.map((s) => (
                      <th key={s} className="pb-1 pr-2 text-center font-semibold">{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m} className="border-t border-snow/5">
                      <td className="py-1 pr-2 text-snow/85">{modelLabel(m)}</td>
                      {BPS.jersey.sizes.map((s) => {
                        const n = players.filter((p) => p.jersey_model === m && p.jersey_size === s).length;
                        return <td key={s} className={`py-1 pr-2 text-center ${n ? "font-bold text-snow" : "text-snow/25"}`}>{n || "·"}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </details>
  );
}

function RegistrationCard({ r }: { r: BpsRegistrationRow }) {
  const st = STATUS[r.status];
  return (
    <li className={`rounded-card bg-ink-3 p-4 ${r.status === "rejected" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-lg font-bold text-snow">{pairLabel(r.team_name, r.players.map((p) => ({ fullName: p.full_name })))}</span>
            <Badge tone={st.tone}>{st.label}</Badge>
          </div>
          <div className="mt-1 text-sm text-snow/65">
            <span className="font-mono text-volt">{r.code}</span> · {categoryLabel(r.category)} · {editionsLabel(r.editions)} · {fmtDate(r.created_at)}
          </div>
          {r.admin_note && <div className="mt-1 text-sm text-coral-soft">Catatan: {r.admin_note}</div>}
        </div>
        <div className="text-right">
          <div className="font-display text-xl font-bold text-snow">{rupiah(r.amount)}</div>
          {r.proof_id && (
            <a href={`/api/admin/bps/proof/${r.proof_id}`} target="_blank" rel="noopener" className="text-sm font-semibold text-coral-soft underline">
              Lihat bukti transfer
            </a>
          )}
        </div>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {r.players.map((p, i) => (
          <div key={i} className="rounded-tile bg-ink-2 p-3 text-sm">
            <div className="flex items-center gap-2 font-semibold text-snow">
              {p.full_name}
              {p.member && <Badge tone="blue">Member · cek 3x main</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-snow/70">
              <a href={`https://wa.me/${p.whatsapp}`} target="_blank" rel="noopener noreferrer" className="underline">+{p.whatsapp}</a>
              <a href={`https://instagram.com/${p.instagram}`} target="_blank" rel="noopener noreferrer" className="underline">@{p.instagram}</a>
            </div>
            <div className="mt-1 text-snow/70">
              Jersey: <span className="font-semibold text-snow">{p.jersey_name}</span> · {modelLabel(p.jersey_model)} · {p.jersey_size}
            </div>
            <div className="mt-1 text-snow/70">
              Level: <span className="font-semibold text-snow">{p.level}</span> · Turnamen: {p.tournament_experience ? p.tournament_detail : "belum pernah"}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3">
        <StatusButtons id={r._id} status={r.status} note={r.admin_note} />
      </div>
    </li>
  );
}

export default async function AdminBpsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const [all, rows] = await Promise.all([listRegistrations(), listRegistrations(sp)]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const editionMissing = sp.edition && !editionByKey(sp.edition);

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={BPS.name}
        description={
          <>
            Dari <Link href={BPS.path} className="underline" target="_blank">basecamppadel.id{BPS.path}</Link> · pending & terverifikasi memakai slot.
          </>
        }
        actions={
          <a href={`/api/admin/bps/export${qs ? `?${qs}` : ""}`} className="btn btn-yellow no-underline whitespace-nowrap">
            Export CSV
          </a>
        }
      />
      <QuotaSummary all={all} />
      <Filters sp={sp} all={all} />
      {editionMissing && <p className="text-sm text-coral-soft">Edisi tidak dikenal.</p>}
      {qs && <div className="text-sm text-snow/60">{rows.length} pendaftaran (difilter)</div>}
      {rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <RegistrationCard key={r._id} r={r} />
          ))}
        </ul>
      ) : (
        <div className="rounded-card bg-ink-3 p-8 text-center text-snow/60">{qs ? "Tidak ada yang cocok." : "Belum ada pendaftaran."}</div>
      )}
      <JerseyRecap all={all} edition={sp.edition} />
    </div>
  );
}
