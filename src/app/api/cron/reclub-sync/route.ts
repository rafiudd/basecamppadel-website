import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { syncEventFromReclub, syncReclubClub } from "@/lib/server/reclubSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  return auth === `Bearer ${secret}`;
}

async function handleSync(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = await createClient();
    const club = await syncReclubClub(supabase);

    // Also sync active web events linked to a Reclub meet with auto-sync enabled
    const { data: linkedEvents } = await supabase
      .from("events")
      .select("id, reclub_meet_code")
      .eq("reclub_auto_sync", true)
      .neq("status", "finished");

    let eventsSynced = 0;
    let rosterAdded = 0;
    for (const ev of linkedEvents ?? []) {
      if (!ev.reclub_meet_code?.trim()) continue;
      try {
        const r = await syncEventFromReclub(supabase, ev.id);
        eventsSynced++;
        rosterAdded += r.addedToRoster;
      } catch {
        // Individual event sync failures don't fail the entire cron run
      }
    }

    return NextResponse.json({ ok: true, club, eventsSynced, rosterAdded });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Sync gagal";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleSync(req);
}

export async function POST(req: NextRequest) {
  return handleSync(req);
}
