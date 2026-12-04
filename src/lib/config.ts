import { LEVEL_NAMES } from "@/lib/coaching";

/** Canonical origin (no trailing slash): metadataBase, robots.txt and sitemap.xml. Set to the production domain on prod. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://basecamppadel.vercel.app").replace(/\/+$/, "");

/** Contact for players (privacy & terms pages); also the consent screen's support email. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "padellensid@gmail.com";
export const WHATSAPP_URL = process.env.NEXT_PUBLIC_WHATSAPP_URL ?? "https://wa.me/";
export const YOUTUBE_URL =
  process.env.NEXT_PUBLIC_YOUTUBE_URL ?? "https://youtube.com/@basecamppadel/live";
export const POINT_OPTIONS = ["0", "15", "30", "40", "AD"] as const;
/** Player levels (admin player form & filters): the coaching levels, lowest first. */
export const LEVELS: readonly string[] = LEVEL_NAMES;

/** Main sponsor logos shown on the OBS overlay (Starting Soon screen + live lower-third). */
export const SPONSOR_LOGOS = [
  "/images/sponsors/mewah-jaya.jpeg",
  "/images/sponsors/kaliandra.jpeg",
];

/**
 * "Lihat demo akun" on /masuk and the /akun-demo pages: the account UI with sample data, no login.
 * Hidden unless NEXT_PUBLIC_ACCOUNT_DEMO=1 (any environment); /akun-demo is a 404 otherwise.
 */
export const ACCOUNT_DEMO = process.env.NEXT_PUBLIC_ACCOUNT_DEMO === "1";

/**
 * "Journey pin" tab on the player profile (src/lib/pinJourney.ts): per-skill missions toward the next
 * pin. Off by default — the Kuning→Biru thresholds came from the design handoff, but Putih→Kuning,
 * Biru→Merah and Merah→Hitam are a draft extension of that pattern and haven't been reviewed by a
 * coach yet. Flip NEXT_PUBLIC_PIN_JOURNEY=1 once that review is done. /akun-demo always shows it
 * regardless, since that page is already gated behind ACCOUNT_DEMO.
 */
export const PIN_JOURNEY_LIVE = process.env.NEXT_PUBLIC_PIN_JOURNEY === "1";

/**
 * The /ai hub (recordings & analysis) is live. Off until that page exists — flip NEXT_PUBLIC_BASECAMP_AI=1
 * when /ai ships. Until then the "Basecamp AI" menu points at the homepage, which is the Basecamp AI page.
 */
export const BASECAMP_AI_LIVE = process.env.NEXT_PUBLIC_BASECAMP_AI === "1";
/** Where the "Basecamp AI" nav/footer link goes. */
export const BASECAMP_AI_HREF = BASECAMP_AI_LIVE ? "/ai" : "/";

/** Media partner logos — shown smaller, separate from the main sponsors. */
export const MEDIA_PARTNER_LOGOS = [
  "/images/sponsors/padellens.png",
];
