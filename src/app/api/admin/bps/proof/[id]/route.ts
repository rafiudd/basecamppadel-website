import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getProof } from "@/lib/server/bps";

/** A BPS payment proof, admins only (proofs aren't in the public bucket). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Tidak punya akses admin." }, { status: 403 });
  }
  const { id } = await params;
  const proof = /^[0-9a-f-]{36}$/.test(id) ? await getProof(id) : null;
  if (!proof) return NextResponse.json({ error: "Bukti transfer tidak ditemukan." }, { status: 404 });
  return new NextResponse(Buffer.from(proof.bytes), {
    headers: {
      "content-type": proof.type,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}
