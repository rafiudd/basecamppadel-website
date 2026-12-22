import { NextRequest, NextResponse } from "next/server";
import type { JobStep } from "@/lib/aiLocal";
import { runStep } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

const STEPS: JobStep[] = ["prepare", "calibrate", "analyze", "scan"];

/**
 * POST /api/ai-local/jobs/[id]/run { step, resolution? } — starts a pipeline step in the
 * background. `resolution` (1080/720/480) only applies to `prepare`.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    const { step, resolution } = (await req.json()) as { step?: string; resolution?: unknown };
    if (!STEPS.includes(step as JobStep)) return NextResponse.json({ error: "Langkah tidak dikenal." }, { status: 400 });
    await runStep(id, step as JobStep, { resolution });
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}
