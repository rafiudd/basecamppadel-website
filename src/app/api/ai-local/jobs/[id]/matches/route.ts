import { NextRequest, NextResponse } from "next/server";
import { saveSegments } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

/**
 * POST /api/ai-local/jobs/[id]/matches { segments, params, process? } — saves the reviewed match
 * segments of a full live; with `process: true` cuts them into match jobs and analyses them in turn.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    await saveSegments(id, body);
    return NextResponse.json({ ok: true }, { status: body.process ? 202 : 200 });
  } catch (err) {
    return errorResponse(err);
  }
}
