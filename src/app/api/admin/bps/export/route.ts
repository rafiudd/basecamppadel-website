import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { BPS } from "@/content/bps2027";
import { categoryLabel, editionsLabel, pairLabel } from "@/lib/bps";
import { listRegistrations } from "@/lib/server/bps";

const modelLabel = (k: string) => BPS.jersey.models.find((m) => m.key === k)?.label ?? k;

/** One row per player (what the committee needs for jerseys, brackets and WhatsApp), filtered like the admin list. */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Tidak punya akses admin." }, { status: 403 });
  }
  const sp = req.nextUrl.searchParams;
  const rows = await listRegistrations({
    edition: sp.get("edition") ?? undefined,
    category: sp.get("category") ?? undefined,
    status: sp.get("status") ?? undefined,
    q: sp.get("q") ?? undefined,
  });
  const header = ["Kode", "Status", "Didaftarkan (WIB)", "Kategori", "Edisi", "Tim", "Pemain #", "Nama lengkap", "Nama jersey", "WhatsApp", "Instagram", "Model jersey", "Ukuran", "Level", "Pengalaman turnamen", "Member", "Biaya", "Catatan admin"];
  const wib = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  const lines = rows.flatMap((r) =>
    r.players.map((p, i) => [
      r.code,
      r.status,
      wib(r.created_at),
      categoryLabel(r.category),
      editionsLabel(r.editions),
      pairLabel(r.team_name, r.players.map((x) => ({ fullName: x.full_name }))),
      String(i + 1),
      p.full_name,
      p.jersey_name,
      p.whatsapp,
      p.instagram,
      modelLabel(p.jersey_model),
      p.jersey_size,
      p.level,
      p.tournament_experience ? p.tournament_detail : "Belum pernah",
      p.member ? "Ya" : "Tidak",
      i === 0 ? String(r.amount) : "",
      r.admin_note,
    ]),
  );
  // Leading =+-@ would run as a formula in Excel/Sheets: prefix with ' (CSV injection).
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = "\uFEFF" + [header, ...lines].map((l) => l.map(cell).join(",")).join("\r\n");
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="bps2027-pendaftaran-${date}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
