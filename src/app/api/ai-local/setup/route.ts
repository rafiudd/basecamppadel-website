import { NextRequest, NextResponse } from "next/server";
import { checkSetup } from "@/lib/server/aiLocalJobs";
import { errorResponse, studioDisabled } from "../guard";

/** GET /api/ai-local/setup[?refresh=1] — is Python/venv/GPU/Gemini ready for the pipeline? */
export async function GET(req: NextRequest) {
  const off = await studioDisabled();
  if (off) return off;
  try {
    return NextResponse.json(await checkSetup(req.nextUrl.searchParams.get("refresh") === "1"));
  } catch (err) {
    return errorResponse(err);
  }
}
