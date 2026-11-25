import type { ClassSchedule } from "@/lib/database.types";
import type { Supa } from "@/lib/server/action";
import { classScheduleFinance, type ClassFinance } from "@/lib/classFinance";
import { courtPricing } from "@/lib/venuePricing";

type ClassLite = { id: string; price: number; total_sessions: number; duration_per_session: number; default_coach_id: string | null };

/** The schedule's own coach, or else the class's default coach ("Coach default" on the class form). */
const coachIdOf = (s: ClassSchedule, cls: ClassLite | undefined) => s.coach_id || cls?.default_coach_id || null;

/**
 * Keuangan of several class schedules at once (the class page's schedules, or a month of the recap),
 * in a fixed number of queries. Helper, not an action.
 */
export async function loadClassFinances(supabase: Supa, schedules: ClassSchedule[], classes: ClassLite[]): Promise<Map<string, ClassFinance>> {
  const result = new Map<string, ClassFinance>();
  if (!schedules.length) return result;
  const ids = schedules.map((s) => s.id);
  const courtIds = [...new Set(schedules.flatMap((s) => s.court_ids ?? []))];
  const coachIds = [...new Set(schedules.map((s) => coachIdOf(s, classes.find((c) => c.id === s.class_id))).filter((id): id is string => !!id))];

  const [{ data: participants }, { data: lines }, { data: courts }, { data: rates }, { data: coaches }] = await Promise.all([
    supabase.from("class_participants").select("schedule_id, payment_status").in("schedule_id", ids),
    supabase.from("class_schedule_transactions").select("*").in("schedule_id", ids).order("created_at"),
    courtIds.length ? supabase.from("courts").select("id, price_per_hour").in("id", courtIds) : Promise.resolve({ data: [] }),
    courtIds.length ? supabase.from("court_hour_rates").select("*").in("court_id", courtIds) : Promise.resolve({ data: [] }),
    coachIds.length ? supabase.from("coaches").select("id, name, rate_per_hour").in("id", coachIds) : Promise.resolve({ data: [] }),
  ]);

  for (const s of schedules) {
    const cls = classes.find((c) => c.id === s.class_id);
    const coachId = coachIdOf(s, cls);
    const coach = (coaches ?? []).find((c) => c.id === coachId);
    result.set(
      s.id,
      classScheduleFinance({
        price: Number(cls?.price) || 0,
        statuses: (participants ?? []).filter((p) => p.schedule_id === s.id).map((p) => p.payment_status),
        totalSessions: Number(cls?.total_sessions) || 1,
        durationMinutes: Number(cls?.duration_per_session) || 90,
        sessionDates: s.session_dates,
        startTime: s.start_time,
        endTime: s.end_time,
        courts: (courts ?? []).filter((c) => (s.court_ids ?? []).includes(c.id)).map((c) => courtPricing(c, rates ?? [])),
        coach: coach ? { name: coach.name, ratePerHour: Number(coach.rate_per_hour) || 0 } : null,
        lines: (lines ?? []).filter((l) => l.schedule_id === s.id).map((l) => ({ id: l.id, type: l.type, label: l.label, amount: Number(l.amount) || 0 })),
      }),
    );
  }
  return result;
}
