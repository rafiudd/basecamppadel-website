import { NextRequest, NextResponse } from "next/server";
import type { JobStep } from "@/lib/aiLocal";
import { runStep } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

const STEPS: JobStep[] = ["prepare", "calibrate", "analyze", "scan"];

/** POST /api/ai-local/jobs/[id]/run { step } — starts a pipeline step in the background. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    const { step } = (await req.json()) as { step?: string };
    if (!STEPS.includes(step as JobStep)) return NextResponse.json({ error: "Langkah tidak dikenal." }, { status: 400 });
    await runStep(id, step as JobStep);
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}
