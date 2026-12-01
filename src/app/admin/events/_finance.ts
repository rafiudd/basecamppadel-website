import type { CompEvent, Court, CourtHourRate } from "@/lib/database.types";
import { coachFee, normalizePrep } from "@/lib/eventPrep";
import { financeSummary, kompetisiPayers, mabarPayers, paymentFor, type AutoLine, type EventFinance, type Payer, type PayerRow } from "@/lib/eventFinance";
import { courtPricing, courtRentalCost, dayOfWeekFromDateStr } from "@/lib/venuePricing";
import type { Supa } from "./_shared";

/** Everything the Keuangan tab shows (helper, not an action). */
export async function loadEventFinance(
  supabase: Supa,
  event: CompEvent,
  courts: Court[],
  hourRates: CourtHourRate[],
): Promise<EventFinance> {
  const prep = normalizePrep(event.prep);
  const [{ data: transactions }, { data: payments }, payers, { data: coach }] = await Promise.all([
    supabase.from("event_transactions").select("*").eq("event_id", event.id).order("created_at"),
    supabase.from("event_payments").select("*").eq("event_id", event.id),
    loadPayers(supabase, event),
    prep.coach_id ? supabase.from("coaches").select("name").eq("id", prep.coach_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const hours = event.duration_hours || 2;
  const rental = courtRentalCost({
    courts: courts.map((c) => courtPricing(c, hourRates)),
    dayOfWeek: event.event_date ? dayOfWeekFromDateStr(event.event_date) : new Date().getDay(),
    startTime: event.start_time?.slice(0, 5) || "",
    durationHours: hours,
  });
  const autoExpenses: AutoLine[] = [
    { label: courts.length ? `Sewa lapangan · ${courts.length} court × ${Math.round(hours * 100) / 100} jam` : "Sewa lapangan", amount: rental },
  ];
  if (prep.coach_needed && prep.coach_id) {
    const fee = coachFee(prep, hours);
    autoExpenses.push({ label: `Fee coach · ${coach?.name ?? "Coach"} × ${fee.hours} jam`, amount: fee.total });
  }

  const price = event.price_amount || 0;
  const rows: PayerRow[] = payers.map((p) => ({ ...p, payment: paymentFor(p, payments ?? []) }));
  const expenses = (transactions ?? []).filter((t) => t.type === "expense");
  const income = (transactions ?? []).filter((t) => t.type === "income");
  const sum = (lines: { amount: number }[]) => lines.reduce((s, l) => s + l.amount, 0);
  const paidAmounts = rows.flatMap((r) => (r.payment ? [r.payment.amount] : []));
  const summary = financeSummary({
    price,
    payerCount: rows.length,
    paidAmounts,
    otherIncome: sum(income),
    expense: sum(autoExpenses) + sum(expenses),
  });
  const unit = event.type === "mabar" ? "pemain" : "tim";

  return {
    summary,
    payers: rows,
    autoExpenses,
    autoIncome: {
      label: `Pendaftaran lunas · ${summary.paidCount} dari ${rows.length} ${unit}`,
      amount: paidAmounts.reduce((s, a) => s + a, 0),
    },
    expenses,
    income,
  };
}

/** Mabar: confirmed Reclub participants + web registrations; kompetisi: the teams. */
async function loadPayers(supabase: Supa, event: CompEvent): Promise<Payer[]> {
  if (event.type === "kompetisi") {
    const [{ data: teams }, { data: links }] = await Promise.all([
      supabase.from("comp_teams").select("id, name").eq("event_id", event.id).order("created_at"),
      supabase.from("comp_team_players").select("team_id, player_id, slot").eq("event_id", event.id),
    ]);
    const players = await loadPlayers(supabase, (links ?? []).map((l) => l.player_id));
    return kompetisiPayers({ teams: teams ?? [], links: links ?? [], players });
  }

  const [{ data: reclub }, { data: web }] = await Promise.all([
    event.reclub_meet_code
      ? supabase.from("reclub_meet_participants").select("reclub_user_id, name, status").eq("meet_code", event.reclub_meet_code).order("name")
      : Promise.resolve({ data: [] }),
    event.gen_event_id
      ? supabase.from("gen_participants").select("player_id").eq("event_id", event.gen_event_id).eq("active", true).order("created_at")
      : Promise.resolve({ data: [] }),
  ]);
  const webPlayerIds = (web ?? []).map((w) => w.player_id).filter((id): id is string => !!id);
  const reclubIds = (reclub ?? []).map((r) => r.reclub_user_id);
  const [byId, { data: byReclub }] = await Promise.all([
    loadPlayers(supabase, webPlayerIds),
    reclubIds.length
      ? supabase.from("players").select("id, name, whatsapp, reclub_user_id").in("reclub_user_id", reclubIds)
      : Promise.resolve({ data: [] }),
  ]);
  return mabarPayers({ reclub: reclub ?? [], webPlayerIds, players: [...byId, ...(byReclub ?? [])] });
}

async function loadPlayers(supabase: Supa, ids: string[]) {
  if (!ids.length) return [];
  const { data } = await supabase.from("players").select("id, name, whatsapp, reclub_user_id").in("id", ids);
  return data ?? [];
}
