import type { Stage } from "@/lib/competition";

/**
 * A logo on a themed overlay. `chip: "light"` (default) sits on a white card, so black/colored logos
 * on a transparent background still read on the dark backdrop; `"none"` puts it straight on the
 * backdrop, for white-on-transparent logos. Without a `src` (or when the file 404s) the name is
 * shown as a text chip instead, so a missing file is visible rather than a blank gap.
 */
export type OverlayLogo = { name: string; src?: string; chip?: "light" | "none"; /** Wordmark drawn beside the image (for a mark-only logo). */ text?: string;
  /** Optical size tweak: a wordmark filling its whole box reads bigger than a padded badge. */ scale?: number;
  /** Max width as a multiple of height, for transparent logos (default 2.6). */ maxRatio?: number;
};

export type OverlayTheme = {
  key: string;
  /** Shown in the edit-event modal's theme picker. */
  label: string;
  colors: {
    /** Backdrop, center of the radial gradient. */
    bg: string;
    /** Backdrop, edges. */
    bgDeep: string;
    /** Borders, serve marker, highlights. */
    accent: string;
    /** Secondary text (stage line, labels). */
    accentSoft: string;
    /** Text drawn on top of `accent`. */
    onAccent: string;
  };
  /** Top-left logos (organizer, apparel). */
  brand: OverlayLogo[];
  /** Top-right event mark: small eyebrow + script word + bold word, e.g. "4TH" "Anniversary" "PADEL TOURNAMENT". */
  mark: { eyebrow?: string; script?: string; title: string };
  /** Footer columns, e.g. Powered by / Supported by / Media Partner. `cols` lays a long list out as a grid. */
  sponsorGroups: { label: string; logos: OverlayLogo[]; cols?: number }[];
  /** "Race to N" shown next to the round on the Match Day card and scoreboard. */
  raceTo?: Partial<Record<Stage, number>>;
  /** Round names; falls back to `DEFAULT_STAGE_NAME`. */
  stageName?: Partial<Record<Stage, string>>;
  /** Bottom-corner pills of the Match Day card: "LIVE ON ▶ <youtube>" and "Follow ◎ @<instagram>". */
  youtube?: string;
  instagram?: string;
};

export const DEFAULT_STAGE_NAME: Record<Stage, string> = {
  group: "Penyisihan",
  r16: "Round of 16",
  qf: "Quarter Final",
  sf: "Semi Final",
  final: "Final",
};

const LAV = "/images/sponsors/lav";

const lav4: OverlayTheme = {
  key: "lav4",
  label: "LAV 4NNIVERSARY",
  colors: { bg: "#1F3A8A", bgDeep: "#0B1640", accent: "#7CC4F0", accentSoft: "#A9D8F5", onAccent: "#0B1640" },
  brand: [
    { name: "LAV", src: `${LAV}/lav.png`, chip: "none" },
    { name: "Fit Crave", src: `${LAV}/fitcrave.png`, chip: "none" },
  ],
  mark: { eyebrow: "4TH", script: "Anniversary", title: "Padel Tournament" },
  // PNGs are transparent and drawn straight on the backdrop; the JPGs have their own solid
  // background, so they keep the white card. Files without a logo yet show as a text chip.
  sponsorGroups: [
    { label: "Powered by", logos: [{ name: "Basecamp Padel", src: "/BasecampPadel_logo.png", chip: "none", text: "Basecamp\nPadel" }] },
    {
      label: "Supported by",
      cols: 5,
      logos: [
        { name: "BRI", src: `${LAV}/bri.png` },
        { name: "Wardah", src: `${LAV}/wardah.jpg` },
        { name: "Kahf", src: `${LAV}/kahf.png`, chip: "none", scale: 0.62 },
        { name: "Java Heritage", src: `${LAV}/java-heritage.png`, chip: "none", scale: 1.1 },
        { name: "Wisata Niaga", src: `${LAV}/wisata-niaga.jpg` },
        { name: "Reta", src: `${LAV}/reta.png`, chip: "none", maxRatio: 2 },
        { name: "Only One", src: `${LAV}/only-one.png`, chip: "none", maxRatio: 2 },
        { name: "Puri Wisata", src: `${LAV}/puri-wisata.png`, chip: "none" },
        { name: "Sembada Diamond", src: `${LAV}/sembada.png`, chip: "none" },
      ],
    },
    { label: "Media Partner", logos: [{ name: "Padellens", src: "/images/sponsors/padellens-sm.png", chip: "none", scale: 0.7, maxRatio: 3.4 }] },
  ],
  raceTo: { group: 4, r16: 4, qf: 4, sf: 4, final: 6 },
  youtube: "basecamppadel.id",
  instagram: "basecamppadel.id",
};

export const OVERLAY_THEMES: Record<string, OverlayTheme> = { [lav4.key]: lav4 };

/** `null` = the default Basecamp overlay. Unknown keys (a theme removed later) fall back to it too. */
export function getOverlayTheme(key: string | null | undefined): OverlayTheme | null {
  return (key && OVERLAY_THEMES[key]) || null;
}
