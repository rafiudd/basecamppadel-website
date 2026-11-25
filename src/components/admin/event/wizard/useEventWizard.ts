"use client";

import { useMemo, useState } from "react";
import { groupLabel, planFormat, shuffle, splitIntoGroups, STAGE_LABEL } from "@/lib/competition";
import { isAmericanoFormat, isFixedFormat } from "@/lib/eventFormats";
import { previewRoundOne } from "@/lib/mabar";
import { courtLabel } from "@/lib/format";
import type { Court, EventType, GenFormat, ScoreMode, Venue } from "@/lib/database.types";
import type { PlayerSummary } from "@/components/admin/event/types";
import type { ReclubImportResult, ReclubMeetInfo } from "@/components/admin/ReclubImportModal";
import type { ReclubImportRow } from "@/app/admin/reclub/actions";
import { inferMabarFormat, matchVenueByName, placeInPairs } from "@/lib/reclub";
import { EMPTY_PREP, type EventPrep } from "@/lib/eventPrep";

export type Step = 1 | 2 | 3 | 4 | 5 | 6;
export type ReclubMirrorPreview = {
  code: string;
  name: string;
  dateLabel: string;
  venueName: string;
  matchedVenueName: string | null;
  confirmedCount: number;
  waitlistCount: number;
  invitedCount: number;
  requestCount: number;
  linkedConfirmedCount: number;
  unlinkedConfirmedCount: number;
};
export type TeamSlot = { p1: string; p2: string; group: string; team?: string | null };
export type PresetSummary = { id: string; name: string };
export type InitialLeagueContext = {
  leagueId?: string;
  volumeId?: string;
  volumeNum?: number;
  title?: string;
  presetId?: string;
};
type Issue = { message: string; fields: string[] };

/** Which format counters a planFormat() message is about. */
function planErrorFields(message: string) {
  if (message.includes("minimal 3 tim")) return ["numTeams", "numGroups"];
  if (message.includes("grup.") && message.startsWith("Minimal 1 grup")) return ["numGroups"];
  if (message.includes("lolos per grup")) return ["advance"];
  return ["numGroups", "advance"]; // too few / too many teams in the knockout
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const emptyTeam = (i: number, groups: number): TeamSlot => ({ p1: "", p2: "", group: groupLabel(i % Math.max(1, groups)), team: null });

/**
 * All state of the Buat Event wizard, plus what each step derives from it. Every field starts empty,
 * and steps are passed in order: "Lanjut" only moves on when the current step is complete.
 */
export function useEventWizard({
  players: serverPlayers,
  venues,
  courts,
  presets,
  initialLeague,
}: {
  players: PlayerSummary[];
  venues: Venue[];
  courts: Court[];
  presets: PresetSummary[];
  initialLeague?: InitialLeagueContext;
}) {
  /** The page's players plus those a Reclub import just created. */
  const [extraPlayers, setExtraPlayers] = useState<PlayerSummary[]>([]);
  const players = useMemo(() => {
    const seen = new Set<string>();
    const out: PlayerSummary[] = [];
    for (const p of [...serverPlayers, ...extraPlayers]) {
      if (!p?.id || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }, [serverPlayers, extraPlayers]);
  const [step, setStep] = useState<Step>(1);
  /** Step 5 (Persiapan) is optional: an event can be created with nothing prepared yet. */
  const [prep, setPrep] = useState<EventPrep>(EMPTY_PREP);
  /** Step 6 (Mirror ke Reclub) is optional: admin can link now or skip for later. */
  const [reclubActive, setReclubActive] = useState(true);
  const [reclubPreview, setReclubPreview] = useState<ReclubMirrorPreview | null>(null);
  const [reclubAutoSync, setReclubAutoSync] = useState(true);
  const [reclubSkip, setReclubSkip] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [type, setType] = useState<EventType | null>(initialLeague?.leagueId ? "kompetisi" : null);
  const isMabar = type === "mabar";

  // ---- kompetisi format (null until set)
  const [numTeams, setNumTeams] = useState<number | null>(null);
  const [numGroups, setNumGroups] = useState<number | null>(null);
  const [advance, setAdvance] = useState<number | null>(null);
  const plan = useMemo(
    () => (numTeams && numGroups && advance ? planFormat({ teams: numTeams, groups: numGroups, advance }) : null),
    [numTeams, numGroups, advance],
  );
  const flow = plan?.sizes.length ? [plan.flow[0], `Top ${advance} lolos → ${plan.qualifiers} tim`, ...plan.koStages.map((s) => STAGE_LABEL[s])] : [];
  const flowSummary = plan ? `${plan.groupMatches} match fase grup · ${plan.koMatches} match knockout${plan.byes ? ` · ${plan.byes} tim dapat bye di babak pertama` : ""}` : "";

  // ---- mabar format
  const [mabarFormat, setMabarFormat] = useState<GenFormat | null>(null);
  const [rounds, setRounds] = useState("");
  const [quota, setQuota] = useState("");
  const [scoreMode, setScoreMode] = useState<ScoreMode>("points");
  const [scoreTarget, setScoreTarget] = useState("24");
  /** Default target for each mode, used when switching modes so the field isn't left stale. */
  const SCORE_MODE_DEFAULT: Record<ScoreMode, string> = { best_of: "3", race_to: "4", points: "24" };
  const changeScoreMode = (m: ScoreMode) => {
    setScoreMode(m);
    setScoreTarget(SCORE_MODE_DEFAULT[m]);
  };
  /** Mabar quota in players (null = no limit); fixed partner fills it with pairs. */
  const maxPlayers = isMabar && Number(quota) >= 4 ? Number(quota) : null;
  const fixed = isMabar && isFixedFormat(mabarFormat);
  const usesPairs = !isMabar || fixed;
  const maxPairs = fixed && maxPlayers !== null ? Math.floor(maxPlayers / 2) : null;

  // ---- teams (kompetisi + fixed-partner mabar)
  const [teams, setTeams] = useState<TeamSlot[]>([]);
  const groupCount = numGroups ?? 1;
  const chosen = teams.flatMap((t) => [t.p1, t.p2]).filter(Boolean);
  const filledTeams = teams.filter((t) => t.p1 && t.p2);

  const setTeamCount = (n: number) => {
    const v = clamp(n, 3, 32);
    setNumTeams(v);
    setNumGroups((g) => (g == null ? g : clamp(g, 1, Math.max(1, Math.floor(v / 2)))));
    setTeams((prev) => {
      if (v >= prev.length) return [...prev, ...Array.from({ length: v - prev.length }, (_, i) => emptyTeam(prev.length + i, groupCount))];
      // drop empty rows from the end first, never a filled team
      const out = [...prev];
      for (let i = out.length - 1; i >= 0 && out.length > v; i--) if (!out[i].p1 && !out[i].p2) out.splice(i, 1);
      return out;
    });
  };
  const setGroupCount = (n: number) => {
    const v = clamp(n, 1, Math.max(1, Math.floor((numTeams ?? 2) / 2)));
    setNumGroups(v);
    setTeams((prev) => prev.map((t, i) => ({ ...t, group: groupLabel(i % v) })));
  };
  const teamActions = {
    setPlayer: (i: number, k: "p1" | "p2", v: string) => setTeams((prev) => prev.map((t, j) => (j === i ? { ...t, [k]: v } : t))),
    setGroup: (i: number, g: string) => setTeams((prev) => prev.map((t, j) => (j === i ? { ...t, group: g } : t))),
    remove: (i: number) => setTeams((prev) => prev.filter((_, j) => j !== i)),
    add: () => setTeams((prev) => (maxPairs !== null && prev.length >= maxPairs ? prev : [...prev, emptyTeam(prev.length, groupCount)])),
    /**
     * Fill every empty slot with a random unused player. Without rows yet (fixed-partner mabar),
     * pair all unused players. The result is computed here, not in a state updater: updaters must be
     * pure (React runs them twice in development) and this one consumes a shuffled list.
     */
    autoPair: () => {
      const used = new Set(chosen);
      const free = shuffle(players.filter((p) => !used.has(p.id)).map((p) => p.id));
      const take = () => free.shift() ?? "";
      const rows = teams.length
        ? teams
        : Array.from({ length: Math.min(Math.floor(free.length / 2), maxPairs ?? Infinity) }, (_, i) => emptyTeam(i, groupCount));
      setTeams(rows.map((t) => ({ ...t, p1: t.p1 || take(), p2: t.p2 || take() })));
    },
    shuffleGroups: () => {
      const idx = teams.map((t, i) => (t.p1 && t.p2 ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return;
      const next = teams.map((t) => ({ ...t }));
      splitIntoGroups(idx, groupCount).forEach((members, gi) => members.forEach((i) => (next[i].group = groupLabel(gi))));
      setTeams(next);
    },
  };

  // ---- details
  const courtsOf = (venueId: string) => courts.filter((c) => c.venue_id === venueId);
  const [title, setTitle] = useState(initialLeague?.title ?? "");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [venueId, setVenueIdRaw] = useState("");
  const [courtIds, setCourtIds] = useState<string[]>([]);
  const [presetId, setPresetId] = useState(initialLeague?.presetId ?? "");
  const [published, setPublished] = useState(false);
  const [durationHours, setDurationHours] = useState("2");
  const [priceAmount, setPriceAmount] = useState("");
  const setVenueId = (id: string) => {
    setVenueIdRaw(id);
    setCourtIds(courtsOf(id).map((c) => c.id)); // a new venue starts with all of its courts
  };
  const toggleCourt = (id: string) => setCourtIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // ---- mabar players + round 1 preview
  const [picked, setPicked] = useState<string[]>([]);
  const [pairSeed, setPairSeed] = useState(0);
  const round1 = previewRoundOne({
    seed: pairSeed,
    players: picked,
    pairs: fixed ? filledTeams.map((t) => [t.p1, t.p2]) : null,
    courts: Math.max(1, courtIds.length),
  });
  const nameOf = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const courtName = (i: number) => (courtIds[i] ? courtLabel(courts.find((c) => c.id === courtIds[i])?.name) : `Court ${i + 1}`);

  // ---- Reclub import (step 3)
  /**
   * Participants of a Reclub meet into this step, and the meet's name, date, time, duration and price
   * into step 4's empty fields. Free mabar ticks the players; pair formats keep Reclub's fixed-partner
   * teams together, then fill the remaining slots in order. Returns a note for the admin.
   */
  const importReclub = ({ meet, players: imported, newPlayers }: ReclubImportResult): string => {
    setExtraPlayers((prev) => {
      const existing = new Set([...serverPlayers.map((p) => p.id), ...prev.map((p) => p.id)]);
      const fresh = newPlayers.filter((p) => !existing.has(p.id));
      return [...prev, ...fresh];
    });
    if (!title.trim()) setTitle(meet.name);
    if (!description.trim() && meet.description) setDescription(meet.description);
    if (!eventDate) setEventDate(meet.date);
    if (!startTime) setStartTime(meet.time);
    setDurationHours(String(meet.durationHours));
    if (!priceAmount && meet.feeAmount) setPriceAmount(String(meet.feeAmount));
    if (!quota && meet.quota) setQuota(String(meet.quota));
    if (!venueId && meet.venueName) {
      const matched = matchVenueByName(meet.venueName, venues);
      if (matched) setVenueId(matched);
    }
    if (!presetId && presets[0]) setPresetId(presets[0].id);
    setReclubPreview((prev) => ({
      code: meet.code,
      name: meet.name,
      dateLabel: meet.date,
      venueName: meet.venueName,
      matchedVenueName: venues.find((v) => v.id === (venueId || matchVenueByName(meet.venueName, venues)))?.name ?? null,
      confirmedCount: prev?.code === meet.code ? prev.confirmedCount : imported.length,
      waitlistCount: prev?.code === meet.code ? prev.waitlistCount : 0,
      invitedCount: prev?.code === meet.code ? prev.invitedCount : 0,
      requestCount: prev?.code === meet.code ? prev.requestCount : 0,
      linkedConfirmedCount: imported.length,
      unlinkedConfirmedCount: 0,
    }));
    setReclubSkip(false);

    if (!usesPairs) {
      const ids = imported.map((p) => p.playerId);
      setPicked((prev) => [...new Set([...prev, ...ids])]);
      return `${ids.length} pemain dari Reclub dicentang.`;
    }

    // kompetisi stops at the format's team count, fixed-partner mabar at its quota
    const limit = isMabar ? (maxPairs ?? Infinity) : (numTeams ?? teams.length);
    const { slots, pairs, soloTeams, singles, left } = placeInPairs(teams, imported, limit, (i) => emptyTeam(i, groupCount));
    setTeams(slots);
    return [
      pairs > 0 && `${pairs} pasangan lengkap dari Reclub dimasukkan.`,
      soloTeams > 0 && `${soloTeams} tim (1 pemain) disiapkan slotnya, lengkapi partnernya.`,
      singles > 0 && `${singles} pemain perorangan diisi ke slot kosong.`,
      left > 0 && `${left} pemain tidak muat, tambah jumlah tim${isMabar ? "/kuota" : ""} di langkah Format.`,
    ]
      .filter(Boolean)
      .join(" ");
  };

  /**
   * Step 1 (Reclub start): populates event metadata from a Reclub meet preview and auto-ticks
   * already-linked confirmed players; unlinked players can be matched at Step 4 (Peserta).
   */
  const applyReclubStart = (meet: ReclubMeetInfo, rows: ReclubImportRow[]) => {
    const inferredFormat = inferMabarFormat(meet);
    if (!type) setType("mabar");
    setMabarFormat(inferredFormat);
    if (!isAmericanoFormat(inferredFormat) && !rounds) setRounds("7");
    if (meet.quota) setQuota(String(meet.quota));

    setTitle(meet.name || "");
    if (meet.description) setDescription(meet.description);
    if (meet.date) setEventDate(meet.date);
    if (meet.time) setStartTime(meet.time);
    setDurationHours(String(meet.durationHours || 2));
    if (meet.feeAmount) setPriceAmount(String(meet.feeAmount));

    const matchedVenueId = meet.venueName ? matchVenueByName(meet.venueName, venues) : null;
    if (matchedVenueId) setVenueId(matchedVenueId);
    if (!presetId && presets[0]) setPresetId(presets[0].id);

    const confirmed = rows.filter((r) => r.status === "confirmed");
    const linkedConfirmed = confirmed.filter((r) => r.how === "linked" && r.playerId);
    const unlinkedConfirmed = confirmed.filter((r) => r.how !== "linked" || !r.playerId);

    const isFixedNext = isFixedFormat(inferredFormat);
    if (isFixedNext) {
      const limit = meet.quota ? Math.floor(meet.quota / 2) : Infinity;
      const { slots } = placeInPairs(
        [],
        linkedConfirmed.map((r) => ({ playerId: r.playerId as string, team: r.team })),
        limit,
        (i) => emptyTeam(i, 1),
      );
      setTeams(slots);
    } else {
      setPicked(linkedConfirmed.map((r) => r.playerId as string));
    }

    setReclubActive(true);
    setReclubSkip(false);
    setReclubPreview({
      code: meet.code,
      name: meet.name,
      dateLabel: meet.date,
      venueName: meet.venueName,
      matchedVenueName: matchedVenueId ? (venues.find((v) => v.id === matchedVenueId)?.name ?? null) : null,
      confirmedCount: confirmed.length,
      waitlistCount: rows.filter((r) => r.status === "waitlisted").length,
      invitedCount: rows.filter((r) => r.status === "invited").length,
      requestCount: rows.filter((r) => r.status === "requested").length,
      linkedConfirmedCount: linkedConfirmed.length,
      unlinkedConfirmedCount: unlinkedConfirmed.length,
    });
  };

  const clearReclub = () => {
    setReclubPreview(null);
    setReclubSkip(false);
  };

  const hasLinkedReclub = Boolean(reclubActive && !reclubSkip && reclubPreview?.code);

  // ---- validation + navigation
  // Step 1: Reclub (optional), Step 2: Tipe, Step 3: Format, Step 4: Peserta, Step 5: Detail & poin, Step 6: Persiapan.
  const issues = (n: Step): Issue[] => {
    const list: Issue[] = [];
    const add = (when: unknown, message: string, ...fields: string[]) => when && list.push({ message, fields });
    if (n === 2) add(!type, "Pilih tipe event dulu.", "type");
    if (n === 3 && isMabar) {
      add(!mabarFormat, "Pilih format mabar.", "mabarFormat");
      add(!isAmericanoFormat(mabarFormat) && Number(rounds) < 1, "Isi jumlah ronde (minimal 1).", "rounds");
      add(quota && Number(quota) < 4, "Kuota minimal 4 pemain.", "quota");
      add(Number(scoreTarget) < 1, "Isi target skor.", "scoreTarget");
    }
    if (n === 3 && !isMabar) {
      add(!numTeams, "Isi jumlah tim.", "numTeams");
      add(!numGroups, "Isi jumlah grup.", "numGroups");
      add(!advance, "Isi jumlah tim lolos per grup.", "advance");
      for (const e of plan?.errors ?? []) add(true, e, ...planErrorFields(e));
    }
    if (n === 4 && usesPairs) {
      const dupes = chosen.filter((id, i) => chosen.indexOf(id) !== i);
      add(
        dupes.length,
        "Ada pemain yang dipilih di lebih dari satu tim.",
        ...teams.flatMap((t, i) => (["p1", "p2"] as const).filter((k) => dupes.includes(t[k])).map((k) => `team:${i}:${k}`)),
      );
      add(fixed && !hasLinkedReclub && filledTeams.length < 2, "Minimal 2 pasangan untuk fixed partner.", "teams");
      if (!isMabar && filledTeams.length) {
        // same rule the server applies when the group schedule is made
        const sizes = Array.from({ length: groupCount }, (_, g) => filledTeams.filter((t) => t.group === groupLabel(g)).length);
        const used = sizes.filter((n) => n > 0); // an empty group is simply not used by the schedule
        add(
          Math.max(...used) - Math.min(...used) > 1,
          `Jumlah tim antar grup harus rata, selisih maksimal 1 (sekarang ${sizes.map((n, g) => (n ? `${groupLabel(g)} ${n}` : null)).filter(Boolean).join(" · ")}).`,
          "groups",
        );
      }
    }
    if (n === 4 && fixed && maxPairs !== null) {
      add(filledTeams.length > maxPairs, `Pasangan (${filledTeams.length}) melebihi kuota ${maxPlayers} pemain (maks ${maxPairs} pasangan).`, "teams");
    }
    if (n === 4 && !usesPairs) {
      add(!hasLinkedReclub && picked.length < 4, "Pilih minimal 4 pemain.", "players");
      add(quota && picked.length > Number(quota), `Peserta (${picked.length}) melebihi kuota (${quota}).`, "players");
    }
    if (n === 5) {
      add(!title.trim(), "Isi nama event.", "title");
      add(!eventDate, "Isi tanggal.", "eventDate");
      add(!startTime, "Isi jam.", "startTime");
      add(!venueId, "Pilih venue.", "venueId");
      add(!courtIds.length, "Pilih minimal 1 court.", "courts");
      add(!presetId, "Pilih preset poin.", "presetId");
    }
    return list;
  };
  const current = issues(step);

  /** "Lanjut": only when the current step is complete, otherwise outline what is missing. */
  const next = () => {
    if (current.length) return setShowErrors(true);
    setShowErrors(false);
    setStep((step + 1) as Step);
  };
  /** Back to an earlier step (the stepper can't jump ahead). */
  const back = (n: Step) => {
    if (n >= step) return;
    setShowErrors(false);
    setStep(n);
  };
  /** Final submit guard: step 5 (details) must be complete; Persiapan never blocks. */
  const canSubmit = () => {
    if (issues(5).length) {
      setStep(5);
      setShowErrors(true);
      return false;
    }
    return true;
  };

  return {
    step,
    next,
    back,
    canSubmit,
    /** After a failed "Lanjut": what is missing on this step (all messages), and whether a field gets outlined. */
    stepErrors: showErrors ? [...new Set(current.map((i) => i.message))] : [],
    invalid: (field: string) => showErrors && current.some((i) => i.fields.includes(field)),
    type,
    setType,
    isMabar,
    fixed,
    usesPairs,
    kompetisi: { numTeams, numGroups, advance, plan, flow, flowSummary, groupCount, setTeamCount, setGroupCount, setAdvance: (n: number) => setAdvance(clamp(n, 1, 8)) },
    mabar: {
      format: mabarFormat,
      setFormat: setMabarFormat,
      rounds,
      setRounds,
      quota,
      setQuota,
      scoreMode,
      setScoreMode: changeScoreMode,
      scoreTarget,
      setScoreTarget,
      picked,
      setPicked,
      maxPlayers,
      maxPairs,
      round1,
      reshuffle: () => setPairSeed((s) => s + 1),
    },
    teams: { list: teams, chosen, filled: filledTeams, ...teamActions },
    details: {
      title,
      setTitle,
      description,
      setDescription,
      eventDate,
      setEventDate,
      startTime,
      setStartTime,
      venueId,
      setVenueId,
      venueCourts: courtsOf(venueId),
      courtIds,
      toggleCourt,
      presetId,
      setPresetId,
      published,
      setPublished,
      durationHours,
      setDurationHours,
      priceAmount,
      setPriceAmount,
    },
    prep,
    setPrep,
    reclub: {
      active: reclubActive,
      setActive: setReclubActive,
      code: hasLinkedReclub ? (reclubPreview?.code ?? "") : "",
      preview: reclubPreview,
      setLinked: setReclubPreview,
      applyStart: applyReclubStart,
      clear: clearReclub,
      autoSync: reclubAutoSync,
      setAutoSync: setReclubAutoSync,
      skip: reclubSkip,
      setSkip: setReclubSkip,
    },
    nameOf,
    courtName,
    players,
    importReclub,
  };
}

export type EventWizard = ReturnType<typeof useEventWizard>;
