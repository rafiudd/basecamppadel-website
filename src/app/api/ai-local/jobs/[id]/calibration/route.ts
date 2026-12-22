import { NextRequest, NextResponse } from "next/server";
import { runStep, saveCalibration } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../../../guard";

/**
 * PUT /api/ai-local/jobs/[id]/calibration { points: [{ key, px: [u, v] }], obsBarTopY }
 * Saves the clicked court points, then starts the calibrate step (homography + crop geometry + preview).
 */
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const { id } = await ctx.params;
    await saveCalibration(id, (await req.json()) as Record<string, unknown>);
    await runStep(id, "calibrate");
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}
