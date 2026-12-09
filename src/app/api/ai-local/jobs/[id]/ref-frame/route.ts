import { NextRequest, NextResponse } from "next/server";
import { setRefFrame } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

/**
 * POST /api/ai-local/jobs/[id]/ref-frame { sec }
 * Takes the calibration frame again at `sec` of the job's video (the frame slider in step 2).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as { sec?: unknown };
    await setRefFrame(id, body.sec);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
