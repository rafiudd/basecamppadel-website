import { NextRequest, NextResponse } from "next/server";
import { createJob, listJobs } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../guard";

/** GET /api/ai-local/jobs — local analysis jobs, newest first. */
export async function GET() {
  const off = await studioDisabled();
  if (off) return off;
  try {
    return NextResponse.json({ jobs: await listJobs() });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/ai-local/jobs — create a job from the "Analisis baru" form (nothing runs yet). */
export async function POST(req: NextRequest) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    return NextResponse.json({ job: await createJob(body) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
