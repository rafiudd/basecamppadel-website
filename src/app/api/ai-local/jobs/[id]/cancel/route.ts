import { NextRequest, NextResponse } from "next/server";
import { cancelJob } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

/** POST /api/ai-local/jobs/[id]/cancel — stops the running step (and its ffmpeg/Python children). */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    await cancelJob(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
