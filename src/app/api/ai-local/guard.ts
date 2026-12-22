import { NextResponse } from "next/server";
import { AI_LOCAL_STUDIO } from "@/lib/aiLocal";
import { getAdminUser } from "@/lib/auth";
import { JobError } from "@/lib/server/aiLocalJobs";

/**
 * The local AI studio routes start Python processes on this machine: they exist only on
 * `npm run dev` (404 everywhere else) and only answer a signed-in admin (the studio is /admin/ai).
 */
export async function studioDisabled(): Promise<NextResponse | null> {
  if (!AI_LOCAL_STUDIO) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { isAdmin } = await getAdminUser();
  return isAdmin ? null : NextResponse.json({ error: "Khusus admin." }, { status: 403 });
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof JobError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("[ai-local]", err);
  return NextResponse.json({ error: err instanceof Error ? err.message : "Terjadi kesalahan." }, { status: 500 });
}
