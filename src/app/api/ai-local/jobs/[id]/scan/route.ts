import { NextRequest, NextResponse } from "next/server";
import { getScan } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

/** GET /api/ai-local/jobs/[id]/scan — per-sample player counts of a full live (scan.json). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    const scan = await getScan(id);
    if (!scan) return NextResponse.json({ error: "Scan belum ada." }, { status: 404 });
    return NextResponse.json(scan);
  } catch (err) {
    return errorResponse(err);
  }
}
