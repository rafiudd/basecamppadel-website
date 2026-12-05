// Domain & collection schema types for Basecamp Padel (MongoDB Atlas).
// Kept compatible with the query adapter and application layer.

import type { FinalStage, KoStage, Stage } from "@/lib/competition";
import type { PhotoSource, PlayDuration, SelfLevel } from "@/lib/accountRules";
import type { EventPrep } from "@/lib/eventPrep";
import type { PaymentMethod } from "@/lib/eventFinance";

export type Gender = "M" | "F";
export type Serve = "A" | "B";
export type MatchStatus = "scheduled" | "live" | "finished";
export type MatchResult = "W" | "L";

export type Player = {
  id: string;
  name: string;
  gender: Gender;
  level: string;
  region: string;
  photo_url: string | null;
  points: number;
  wins: number;
  losses: number;
  points_adjustment: number;
  level_color?: string;
  level_overridden?: boolean;
  level_override_reason?: string | null;
  active: boolean;
  whatsapp: string | null; // normalized 628…, filled by admin so a new account can link to this player
  reclub_user_id?: number | null; // Reclub userId, linked on a confirmed Reclub participant import
  reclub_name?: string | null; // that Reclub user's name and username when linked, to show who it is
  reclub_username?: string | null;
  created_at: string;
};

export const DOMINANT_HANDS = ["R", "L"] as const;
export type DominantHand = (typeof DOMINANT_HANDS)[number];
export const COURT_POSITIONS = ["right", "left", "both"] as const;
export type CourtPosition = (typeof COURT_POSITIONS)[number];

export const DEFAULT_MATCH_SETS: [number, number] = [0, 0];

/** A player account (Google login), see 0012_player_accounts.sql. */
export type Profile = {
  user_id: string;
  email: string;
  full_name: string;
  nickname: string;
  gender: Gender;
  whatsapp: string;
  region: string;
  dominant_hand: DominantHand | null;
  position: CourtPosition | null;
  photo_url: string | null;
  instagram: string; // handle without "@"
  play_duration: PlayDuration | null;
  self_level: SelfLevel | null;
  photo_source: PhotoSource | null; // null = set before 0017
  player_id: string | null;
  claim_player_id: string | null;
  created_at: string;
  updated_at: string;
};

export type Session = {
  id: string;
  tag: string;
  title: string;
  venue: string;
  session_date: string; // YYYY-MM-DD
  time_range: string;
  price: string;
  slots: number | null;
  whatsapp_url: string | null;
  published: boolean;
  created_at: string;
};

export type Match = {
  id: string;
  session_id: string | null;
  session_label: string;
  venue: string;
  set_label: string;
  team_a_name: string;
  team_b_name: string;
  team_a_player_ids: string[];
  team_b_player_ids: string[];
  team_a_sets: number[];
  team_b_sets: number[];
  team_a_game: string;
  team_b_game: string;
  serve: Serve;
  is_live: boolean;
  stream_url: string | null;
  court_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  timer_running: boolean;
  timer_start: string | null;
  timer_base_seconds: number;
  status: MatchStatus;
  winner: Serve | null;
  // competition (null / defaults for regular matches)
  event_id: string | null;
  stage: Stage | null;
  group_label: string | null;
  round_no: number | null;
  bracket_pos: number | null;
  team_a_id: string | null;
  team_b_id: string | null;
  team_a_games: number;
  team_b_games: number;
  winner_team_id: string | null;
  is_wo: boolean;
  is_bye: boolean;
  next_match_id: string | null;
  next_slot: Serve | null;
  gen_match_id: string | null; // mabar court (0007)
  created_at: string;
  updated_at: string;
};

export type MatchHistory = {
  id: string;
  match_id: string | null;
  player_id: string;
  session_label: string;
  opponent_label: string;
  result: MatchResult;
  points_delta: number;
  stream_url: string | null;
  created_at: string;
};

export type Venue = {
  id: string;
  name: string;
  active: boolean;
  created_at: string;
};

/**
 * Admin override of a "Journey pin" transition's missions (src/lib/pinJourney.ts's PIN_MISSIONS is
 * the fallback default when no row exists for a level). `id` is the level's slug (see
 * src/lib/server/pinJourney.ts's LEVEL_SLUG), not a random uuid.
 */
export type PinJourneyConfig = {
  id: string;
  level: string;
  missions: unknown[];
  updated_at: string;
};

export type Court = {
  id: string;
  name: string;
  venue_id: string | null;
  /** Base (non-prime) court rental rate, Rp per hour. */
  price_per_hour: number;
  active: boolean;
  created_at: string;
};

/** An override rate for one (day of week, hour) cell at a court — 0 = Sunday .. 6 = Saturday, matches
 *  JS Date#getDay(); hour is 0-23. A cell with no row here just uses the court's base price_per_hour.
 *  The admin form can write the same grid to several courts at once when a venue's courts share a price. */
export type CourtHourRate = {
  id: string;
  court_id: string;
  day_of_week: number;
  hour: number;
  price_per_hour: number;
  created_at: string;
};

export type GenFormat = "americano" | "mexicano" | "fixed_americano" | "fixed_mexicano";
/** How "winning a game" is framed for display; score entry is always one number per side regardless. */
export type ScoreMode = "best_of" | "race_to" | "points";
export type GenEventStatus = "draft" | "active" | "finished";

export type GenEvent = {
  id: string;
  title: string;
  format: GenFormat;
  points_target: number;
  court_ids: string[];
  status: GenEventStatus;
  sync_to_leaderboard: boolean;
  created_at: string;
};

export type GenParticipant = {
  id: string;
  event_id: string;
  player_id: string | null;
  display_name: string;
  team_no: number | null;
  /**
   * 1-based index into the event's `court_ids` (court 1, 2, …) — individual Americano only, opt-in:
   * when every checked-in player has one set, `planWholeSchedule` splits into a separate Americano
   * per court instead of pooling everyone across all courts. Null means "no group, use the shared pool".
   */
  court_no: number | null;
  total_points: number;
  sits_out_count: number;
  checked_in: boolean;
  active: boolean;
  created_at: string;
};

export type GenRound = {
  id: string;
  event_id: string;
  round_no: number;
  created_at: string;
};

export type GenMatch = {
  id: string;
  round_id: string;
  court_id: string | null;
  team_a_participant_ids: string[];
  team_b_participant_ids: string[];
  team_a_points: number | null;
  team_b_points: number | null;
  created_at: string;
};

export type EventType = "mabar" | "kompetisi";
export type EventStatus = "draft" | "active" | "finished";
export type EventPoints = Record<FinalStage, number>;

/** Named CompEvent to avoid clashing with the DOM Event type. */
export type CompEvent = {
  id: string;
  slug: string;
  type: EventType;
  title: string;
  description: string;
  event_date: string | null; // YYYY-MM-DD
  start_time: string | null; // HH:MM:SS
  venue_id: string | null;
  court_ids: string[];
  /** YouTube live link per court id, set from the edit-event modal (not at creation). */
  court_stream_urls: Record<string, string>;
  price: string;
  /** Registration fee, Rp per team (kompetisi) or per player (mabar) — drives the auto income line on the Keuangan tab. */
  price_amount: number;
  /** Session length in hours, used for the court-rental cost estimate. */
  duration_hours: number;
  whatsapp_url: string | null;
  num_teams: number;
  num_groups: number;
  advance_per_group: number;
  ko_start: KoStage;
  match_minutes: number;
  points: EventPoints;
  published: boolean;
  status: EventStatus;
  bracket_generated: boolean;
  bracket_stale: boolean;
  draw_seed: number;
  // mabar (0006)
  mabar_format: GenFormat | null;
  points_target: number;
  score_mode: ScoreMode;
  rounds: number;
  gen_event_id: string | null;
  point_preset_id: string | null;
  mabar_points: MabarPoints;
  quota: number | null;
  league_id: string | null;
  league_volume_id: string | null;
  volume_number: number | null;
  reclub_meet_code?: string | null;
  reclub_auto_sync?: boolean;
  reclub_last_synced_at?: string | null;
  /** Persiapan (venue, coach, equipment); absent on events made before it existed — read via normalizePrep. */
  prep?: EventPrep | null;
  /** Key into OVERLAY_THEMES (src/lib/overlayThemes.ts); absent/null = the default Basecamp overlay. */
  overlay_theme?: string | null;
  created_at: string;
};

export type League = {
  id: string;
  slug: string;
  name: string;
  organizer: string;
  description: string;
  total_volumes: number;
  point_preset_id: string | null;
  points: EventPoints;
  published: boolean;
  created_at: string;
  updated_at: string;
};

export type LeagueVolume = {
  id: string;
  league_id: string;
  volume_number: number;
  is_final: boolean;
  event_id: string | null;
  approx_date: string;
  created_at: string;
};

/** Leaderboard points for a mabar: `ranks[i]` for final position i + 1, `participant` for everyone else. */
export type MabarPoints = { ranks: number[]; participant: number };

/** A manual expense/income line on an event's Keuangan tab (the court-rental cost and registration
 *  income lines are computed on the fly, not stored here). */
export type EventTransaction = {
  id: string;
  event_id: string;
  type: "expense" | "income";
  label: string;
  amount: number;
  created_at: string;
};

/**
 * A registration marked paid on an event's Keuangan tab (no row = not paid). Identifies the payer
 * by whichever ids it had: a kompetisi team, a web player, and/or a Reclub user.
 */
export type EventPayment = {
  id: string;
  event_id: string;
  player_id: string | null;
  reclub_user_id: number | null;
  team_id: string | null;
  /** Payer name when marked, so the row still reads right if the registration goes away */
  name: string;
  /** Rp, the event price when marked */
  amount: number;
  method: PaymentMethod;
  paid_at: string;
  created_at: string;
};

export type CompTeam = {
  id: string;
  event_id: string;
  name: string;
  group_label: string | null;
  final_stage: FinalStage | null;
  created_at: string;
};

export type CompTeamPlayer = { team_id: string; event_id: string; player_id: string; slot: number };

export type PlayerAward = {
  id: string;
  event_id: string;
  player_id: string;
  team_id: string | null;
  stage: FinalStage | "mabar";
  rank: number | null; // mabar final place
  points: number;
  created_at: string;
};

export type CompScoreLog = {
  id: string;
  event_id: string | null;
  match_id: string | null;
  user_id: string | null;
  action: "finish" | "correct";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type PointCategoryItem = {
  id: string;
  name: string;
  desc?: string;
  points: number | "";
  checked: boolean;
  isCustom?: boolean;
};

export type PointPresetRules = {
  mabar: PointCategoryItem[];
  kompetisi: PointCategoryItem[];
};

export type PointPreset = {
  id: string;
  name: string;
  is_default: boolean;
  rules: PointPresetRules;
  created_at: string;
  updated_at: string;
};

export type Coach = {
  id: string;
  name: string;
  slug: string;
  user_id: string | null;
  active: boolean;
  venue_id: string | null;
  position: CourtPosition | null;
  whatsapp: string;
  instagram: string;
  bio: string;
  photo_url: string | null;
  /** Coaching fee per hour, Rp; 0 = not set */
  rate_per_hour: number;
  created_at: string;
};

export type CoachingSkill = {
  id: string;
  type: "teknik" | "in_game";
  category: string;
  name: string;
  sort_order: number;
  active: boolean;
  created_at: string;
};

export type CoachingSession = {
  id: string;
  title: string;
  session_date: string;
  venue_id: string | null;
  venue_name: string;
  event_id: string | null;
  default_skill_ids: string[];
  status: "draft" | "active" | "finished";
  created_at: string;
};

export type CoachingGroup = {
  id: string;
  session_id: string;
  name: string;
  color: string;
  coach_id: string | null;
  created_at: string;
};

export type CoachingSessionPlayer = {
  id: string;
  session_id: string;
  group_id: string | null;
  player_id: string;
  created_at: string;
};

export type CoachingAssessment = {
  id: string;
  session_id: string;
  player_id: string;
  coach_id: string | null;
  group_id: string | null;
  scores: Record<string, number>;
  active_skill_ids: string[];
  evaluation: string;
  next_practice: string;
  published_to_player: boolean;
  status: "draft" | "submitted";
  computed_level: string | null;
  override_level: string | null;
  override_reason: string | null;
  updated_at: string;
  created_at: string;
};

export type ClassCategory = "dasar" | "teknik" | "taktik" | "mf" | "khusus";

export type ClassItem = {
  id: string;
  slug: string;
  title: string;
  category: ClassCategory;
  description: string;
  suitable_pins: string[];
  video_url: string | null;
  cover_image_url: string | null;
  gallery_urls: string[];
  total_sessions: number;
  duration_per_session: number;
  capacity: number;
  price: number;
  default_coach_id: string | null;
  min_participants: number;
  learning_points: string[];
  sessions_breakdown: any;
  requirements: string[];
  published: boolean;
  is_new: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ClassScheduleStatus = "active" | "full" | "completed" | "cancelled";

export type ClassSchedule = {
  id: string;
  class_id: string;
  coach_id: string | null;
  venue_id: string | null;
  dates_label: string;
  time_range: string;
  start_date: string;
  /** Each session's date (YYYY-MM-DD, sorted); absent on schedules made before dates were picked */
  session_dates?: string[];
  /** "HH:MM"; absent on older schedules (only `time_range` text) */
  start_time?: string | null;
  end_time?: string | null;
  /** Courts booked for every session, for the court-rental cost */
  court_ids?: string[];
  custom_capacity: number | null;
  status: ClassScheduleStatus;
  created_at: string;
};

/** A manual expense/income line on a class schedule's Keuangan (court rental and coach fee are computed). */
export type ClassScheduleTransaction = {
  id: string;
  schedule_id: string;
  class_id: string;
  type: "expense" | "income";
  label: string;
  amount: number;
  created_at: string;
};

export type ClassParticipantPaymentStatus = "pending" | "paid" | "refunded" | "cancelled";

export type ClassParticipant = {
  id: string;
  schedule_id: string;
  class_id: string;
  player_id: string | null;
  user_id: string | null;
  name: string;
  phone: string;
  payment_status: ClassParticipantPaymentStatus;
  attendance: any;
  notes: string;
  created_at: string;
};

export type ClassComment = {
  id: string;
  class_id: string;
  user_id: string | null;
  player_id: string | null;
  author_name: string;
  comment: string;
  parent_id: string | null;
  coach_id: string | null;
  is_coach_reply: boolean;
  hidden: boolean;
  created_at: string;
};

export type ClassReview = {
  id: string;
  class_id: string;
  schedule_id: string | null;
  participant_id: string | null;
  user_id: string | null;
  player_id: string | null;
  author_name: string;
  rating: number;
  content: string;
  coach_reply: string | null;
  coach_reply_at: string | null;
  hidden: boolean;
  created_at: string;
};

export type ReclubMeetArchive = {
  id: string;
  code: string;
  url: string;
  name: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  duration_hours: number;
  fee_amount: number;
  quota: number | null;
  venue_name: string;
  club_slug: string | null;
  is_past: boolean;
  confirmed_count: number;
  waitlist_count: number;
  invited_count: number;
  request_count: number;
  last_synced_at: string;
  created_at: string;
};

export type ReclubParticipantStatus = "confirmed" | "waitlisted" | "invited" | "requested" | "maybe" | "other";

export type ReclubMeetParticipant = {
  id: string;
  meet_code: string;
  meet_date: string; // YYYY-MM-DD
  meet_time: string; // HH:MM
  meet_name: string;
  venue_name: string;
  reclub_user_id: number;
  name: string;
  username: string;
  gender: Gender | null;
  image_url: string | null;
  status: ReclubParticipantStatus;
  is_host: boolean;
  team: string | null;
  synced_at: string;
};

export type ReclubMatchDismissal = {
  id: string;
  reclub_user_id: number;
  player_id: string;
  created_at: string;
};

export type CrmActivityType = "wa_sent" | "email_sent" | "invited" | "note";

export type CrmActivity = {
  id: string;
  player_id: string | null;
  reclub_user_id: number | null;
  type: CrmActivityType;
  summary: string;
  actor_name: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
};

export type CrmLead = {
  id: string;
  reclub_user_id: number | null;
  reclub_username?: string | null;
  player_id: string | null;
  name: string;
  gender: Gender | null;
  photo_url?: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  source?: string | null;
  created_at: string;
  updated_at: string;
};

export type EventInvitation = {
  id: string;
  event_id: string;
  player_id: string | null;
  reclub_user_id: number | null;
  name: string;
  channel: "wa" | "email";
  destination: string;
  status: "sent" | "failed";
  provider_message_id: string | null;
  error_message: string | null;
  sent_at: string;
};

type Insert<T, Required extends keyof T> = Pick<T, Required> & Partial<Omit<T, Required>>;

export type Database = {
  public: {
    Tables: {
      players: {
        Row: Player;
        Insert: Insert<Player, "name" | "gender">;
        Update: Partial<Player>;
        Relationships: [];
      };
      sessions: {
        Row: Session;
        Insert: Insert<Session, "title" | "venue" | "session_date">;
        Update: Partial<Session>;
        Relationships: [];
      };
      matches: {
        Row: Match;
        Insert: Partial<Match>;
        Update: Partial<Match>;
        Relationships: [];
      };
      match_history: {
        Row: MatchHistory;
        Insert: Insert<MatchHistory, "player_id" | "result" | "points_delta">;
        Update: Partial<MatchHistory>;
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: Insert<Profile, "user_id" | "nickname" | "gender" | "whatsapp">;
        Update: Partial<Profile>;
        Relationships: [];
      };
      admin_users: {
        Row: { user_id: string; created_at: string; role?: string; coach_id?: string | null; active?: boolean };
        Insert: { user_id: string; created_at?: string; role?: string; coach_id?: string | null; active?: boolean };
        Update: { user_id?: string; role?: string; coach_id?: string | null; active?: boolean };
        Relationships: [];
      };
      venues: {
        Row: Venue;
        Insert: Insert<Venue, "name">;
        Update: Partial<Venue>;
        Relationships: [];
      };
      courts: {
        Row: Court;
        Insert: Insert<Court, "name">;
        Update: Partial<Court>;
        Relationships: [];
      };
      court_hour_rates: {
        Row: CourtHourRate;
        Insert: Insert<CourtHourRate, "court_id" | "day_of_week" | "hour" | "price_per_hour">;
        Update: Partial<CourtHourRate>;
        Relationships: [];
      };
      gen_events: {
        Row: GenEvent;
        Insert: Insert<GenEvent, "format">;
        Update: Partial<GenEvent>;
        Relationships: [];
      };
      gen_participants: {
        Row: GenParticipant;
        Insert: Insert<GenParticipant, "event_id" | "display_name">;
        Update: Partial<GenParticipant>;
        Relationships: [];
      };
      gen_rounds: {
        Row: GenRound;
        Insert: Insert<GenRound, "event_id" | "round_no">;
        Update: Partial<GenRound>;
        Relationships: [];
      };
      gen_matches: {
        Row: GenMatch;
        Insert: Insert<GenMatch, "round_id">;
        Update: Partial<GenMatch>;
        Relationships: [];
      };
      events: {
        Row: CompEvent;
        Insert: Insert<CompEvent, "slug" | "title">;
        Update: Partial<CompEvent>;
        Relationships: [];
      };
      comp_teams: {
        Row: CompTeam;
        Insert: Insert<CompTeam, "event_id" | "name">;
        Update: Partial<CompTeam>;
        Relationships: [];
      };
      comp_team_players: {
        Row: CompTeamPlayer;
        Insert: Insert<CompTeamPlayer, "team_id" | "event_id" | "player_id">;
        Update: Partial<CompTeamPlayer>;
        Relationships: [];
      };
      player_awards: {
        Row: PlayerAward;
        Insert: Insert<PlayerAward, "event_id" | "player_id" | "stage">;
        Update: Partial<PlayerAward>;
        Relationships: [];
      };
      comp_score_log: {
        Row: CompScoreLog;
        Insert: Insert<CompScoreLog, "action">;
        Update: Partial<CompScoreLog>;
        Relationships: [];
      };
      point_presets: {
        Row: PointPreset;
        Insert: Insert<PointPreset, "name">;
        Update: Partial<PointPreset>;
        Relationships: [];
      };
      coaches: {
        Row: Coach;
        Insert: Insert<Coach, "name">;
        Update: Partial<Coach>;
        Relationships: [];
      };
      coaching_skills: {
        Row: CoachingSkill;
        Insert: Insert<CoachingSkill, "name" | "type" | "category">;
        Update: Partial<CoachingSkill>;
        Relationships: [];
      };
      coaching_sessions: {
        Row: CoachingSession;
        Insert: Insert<CoachingSession, "title" | "session_date">;
        Update: Partial<CoachingSession>;
        Relationships: [];
      };
      coaching_groups: {
        Row: CoachingGroup;
        Insert: Insert<CoachingGroup, "session_id" | "name">;
        Update: Partial<CoachingGroup>;
        Relationships: [];
      };
      coaching_session_players: {
        Row: CoachingSessionPlayer;
        Insert: Insert<CoachingSessionPlayer, "session_id" | "player_id">;
        Update: Partial<CoachingSessionPlayer>;
        Relationships: [];
      };
      coaching_assessments: {
        Row: CoachingAssessment;
        Insert: Insert<CoachingAssessment, "session_id" | "player_id">;
        Update: Partial<CoachingAssessment>;
        Relationships: [];
      };
      leagues: {
        Row: League;
        Insert: Insert<League, "slug" | "name">;
        Update: Partial<League>;
        Relationships: [];
      };
      league_volumes: {
        Row: LeagueVolume;
        Insert: Insert<LeagueVolume, "league_id" | "volume_number">;
        Update: Partial<LeagueVolume>;
        Relationships: [];
      };
      classes: {
        Row: ClassItem;
        Insert: Insert<ClassItem, "slug" | "title" | "category">;
        Update: Partial<ClassItem>;
        Relationships: [];
      };
      class_schedules: {
        Row: ClassSchedule;
        Insert: Insert<ClassSchedule, "class_id" | "dates_label" | "time_range">;
        Update: Partial<ClassSchedule>;
        Relationships: [];
      };
      class_participants: {
        Row: ClassParticipant;
        Insert: Insert<ClassParticipant, "schedule_id" | "class_id" | "name">;
        Update: Partial<ClassParticipant>;
        Relationships: [];
      };
      class_comments: {
        Row: ClassComment;
        Insert: Insert<ClassComment, "class_id" | "author_name" | "comment">;
        Update: Partial<ClassComment>;
        Relationships: [];
      };
      class_reviews: {
        Row: ClassReview;
        Insert: Insert<ClassReview, "class_id" | "author_name" | "rating" | "content">;
        Update: Partial<ClassReview>;
        Relationships: [];
      };
      event_transactions: {
        Row: EventTransaction;
        Insert: Insert<EventTransaction, "event_id" | "type" | "label">;
        Update: Partial<EventTransaction>;
        Relationships: [];
      };
      class_schedule_transactions: {
        Row: ClassScheduleTransaction;
        Insert: Insert<ClassScheduleTransaction, "schedule_id" | "class_id" | "type" | "label">;
        Update: Partial<ClassScheduleTransaction>;
        Relationships: [];
      };
      event_payments: {
        Row: EventPayment;
        Insert: Insert<EventPayment, "event_id" | "name" | "amount" | "method" | "paid_at">;
        Update: Partial<EventPayment>;
        Relationships: [];
      };
      reclub_meets: {
        Row: ReclubMeetArchive;
        Insert: Insert<ReclubMeetArchive, "code" | "url" | "name" | "date" | "time">;
        Update: Partial<ReclubMeetArchive>;
        Relationships: [];
      };
      reclub_meet_participants: {
        Row: ReclubMeetParticipant;
        Insert: Insert<ReclubMeetParticipant, "meet_code" | "meet_date" | "meet_time" | "meet_name" | "reclub_user_id" | "name">;
        Update: Partial<ReclubMeetParticipant>;
        Relationships: [];
      };
      reclub_match_dismissals: {
        Row: ReclubMatchDismissal;
        Insert: Insert<ReclubMatchDismissal, "reclub_user_id" | "player_id">;
        Update: Partial<ReclubMatchDismissal>;
        Relationships: [];
      };
      crm_activities: {
        Row: CrmActivity;
        Insert: Insert<CrmActivity, "type" | "summary">;
        Update: Partial<CrmActivity>;
        Relationships: [];
      };
      crm_leads: {
        Row: CrmLead;
        Insert: Insert<CrmLead, "name">;
        Update: Partial<CrmLead>;
        Relationships: [];
      };
      event_invitations: {
        Row: EventInvitation;
        Insert: Insert<EventInvitation, "event_id" | "name" | "channel" | "destination" | "status">;
        Update: Partial<EventInvitation>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      is_coach: { Args: Record<string, never>; Returns: boolean };
      has_admin_access: { Args: Record<string, never>; Returns: boolean };
      coaching_apply_level: { Args: { p_player_id: string; p_level: string }; Returns: undefined };
      coaching_set_session_status: { Args: { p_session_id: string; p_status: string }; Returns: undefined };
      finalize_match: {
        Args: {
          p_match_id: string;
          p_winner: Serve;
          p_win_points: number;
          p_loss_points: number;
        };
        Returns: undefined;
      };
      comp_set_result: {
        Args: { p_match_id: string; p_games_a: number; p_games_b: number; p_wo?: Serve | null };
        Returns: undefined;
      };
      account_save_profile: {
        Args: {
          p_nickname: string;
          p_gender: Gender;
          p_whatsapp: string;
          p_region: string;
          p_hand: DominantHand | "";
          p_position: CourtPosition | "";
          p_photo_url: string | null;
          p_remove_photo?: boolean;
          p_full_name?: string;
          p_instagram?: string;
          p_play_duration?: PlayDuration | "";
          p_self_level?: SelfLevel | "";
          p_photo_source?: "google" | "upload" | "";
        };
        Returns: "linked" | "choose" | "created" | "saved";
      };
      account_name_candidates: {
        Args: Record<string, never>;
        Returns: Pick<Player, "id" | "name" | "gender" | "region" | "points" | "photo_url">[];
      };
      account_choose_player: { Args: { p_player: string | null }; Returns: undefined };
      account_delete: { Args: { p_confirm: string }; Returns: undefined };
      account_set_default_photo: { Args: { p_photo_url: string }; Returns: undefined };
      account_resolve_claim: { Args: { p_uid: string; p_approve: boolean }; Returns: undefined };
      comp_finish_event: {
        Args: { p_event_id: string; p_stages: { team_id: string; stage: FinalStage }[] };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
