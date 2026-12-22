import type { AgendaItem, AgendaKind, AgendaStatus } from "@/lib/agenda";

/** Colour + label per schedule kind — shared by /agenda and the homepage "Main minggu ini". */
export const AGENDA_KINDS: { key: AgendaKind; label: string; dot: string; pill: string }[] = [
  { key: "mabar", label: "Mabar", dot: "bg-volt ring-1 ring-inset ring-ink/25", pill: "bg-volt text-ink" },
  { key: "kompetisi", label: "Kompetisi", dot: "bg-coral", pill: "bg-coral text-ink" },
  { key: "liga", label: "Liga", dot: "bg-indigo ring-1 ring-inset ring-snow/40", pill: "bg-indigo text-snow" },
  { key: "kelas", label: "Kelas", dot: "bg-[#3E8E5A]", pill: "bg-[#3E8E5A] text-white" },
];

export const AGENDA_KIND = Object.fromEntries(AGENDA_KINDS.map((k) => [k.key, k])) as Record<
  AgendaKind,
  (typeof AGENDA_KINDS)[number]
>;

export const AGENDA_STATUS: Record<AgendaStatus, { label: string; className: string }> = {
  open: { label: "Buka", className: "bg-[#E3F5D9] text-[#2F6B12]" },
  almost: { label: "Hampir penuh", className: "bg-[#FFE4DE] text-[#A8321A]" },
  full: { label: "Penuh", className: "bg-[#ECE6DC] text-ink/80" },
  live: { label: "Berlangsung", className: "bg-coral text-ink" },
  finished: { label: "Selesai", className: "bg-ink/8 text-ink/70" },
  running: { label: "Berjalan", className: "bg-[#E4E2F3] text-[#2C2670]" },
  new: { label: "Batch baru", className: "bg-[#FFF4D1] text-[#6B5200]" },
};

/** The action button for an agenda row. */
export function agendaCta(item: AgendaItem): { label: string; primary: boolean } {
  if (item.kind === "kelas") return item.status === "new" ? { label: "Ambil kursi", primary: true } : { label: "Lihat kelas", primary: false };
  switch (item.status) {
    case "open":
    case "almost":
      return { label: "Daftar", primary: true };
    case "live":
      return { label: "Lihat skor live", primary: true };
    case "finished":
      return { label: "Lihat hasil", primary: false };
    default:
      return { label: "Lihat detail", primary: false };
  }
}

export const agendaPillClass = "px-2 py-0.5 rounded-full text-2xs font-bold";
