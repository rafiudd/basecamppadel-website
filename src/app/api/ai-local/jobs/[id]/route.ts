import { NextRequest, NextResponse } from "next/server";
import { deleteJob, getJobDetail } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../guard";

/** GET /api/ai-local/jobs/[id] — job input, current step status, artifacts and the log tail (polled). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await getJobDetail(id));
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/ai-local/jobs/[id] — removes the job folder (clip, videos, result). */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    await deleteJob(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
