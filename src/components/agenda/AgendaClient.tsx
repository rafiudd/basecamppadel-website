"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { WHATSAPP_URL } from "@/lib/config";
import { addDays } from "@/lib/classSchedule";
import { formatDateShortIndo, formatSessionDay, parseDateParts } from "@/lib/format";
import type { AgendaData, AgendaItem, AgendaKind } from "@/lib/agenda";
import { AGENDA_KIND as KIND, AGENDA_KINDS as KINDS, AGENDA_STATUS as STATUS, agendaCta as cta, agendaPillClass as pillClass } from "./agendaStyles";

function AgendaCard({ item }: { item: AgendaItem }) {
  const action = cta(item);
  const pct = item.fill && item.fill.capacity > 0 ? Math.min(100, Math.round((item.fill.current / item.fill.capacity) * 100)) : 0;
  return (
    <article className="flex flex-wrap items-center gap-x-5 gap-y-4 p-4 md:px-5 md:py-[18px] rounded-panel bg-white border border-ink/8">
      <div className="w-16 flex-none">
        <div className="font-display font-bold text-xl leading-tight">{item.start ?? "—"}</div>
        <div className="text-xs text-ink/60">{item.end ? `s/d ${item.end}` : item.start ? "" : "Jam menyusul"}</div>
      </div>
      <div className="flex-[1_1_260px] min-w-0 flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          <span className={`${pillClass} ${KIND[item.kind].pill}`}>{KIND[item.kind].label}</span>
          <span className={`${pillClass} ${STATUS[item.status].className}`}>{STATUS[item.status].label}</span>
        </div>
        <h4 className="m-0 font-display font-bold text-card leading-heading">{item.title}</h4>
        {(item.place || item.info) && (
          <div className="text-sm text-ink/65">{[item.place, item.info].filter(Boolean).join(" · ")}</div>
        )}
        {item.fill && (
          <div className="flex items-center gap-2.5 max-w-[320px]">
            <span className="flex-1 h-1.5 rounded-full bg-[#F1ECE3] overflow-hidden">
              <span className={`block h-full rounded-full ${pct >= 85 ? "bg-coral" : "bg-indigo"}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="text-xs font-semibold text-ink/80">
              {item.fill.current}/{item.fill.capacity} {item.fill.unit}
            </span>
          </div>
        )}
        {item.note && <div className="text-caption text-ink/80">{item.note}</div>}
      </div>
      <div className="flex flex-col items-end gap-2 ml-auto">
        {item.price && <span className="font-display font-bold">{item.price}</span>}
        <Link
          href={item.href}
          className={`h-11 px-5 rounded-full flex items-center font-semibold text-sm no-underline whitespace-nowrap transition-colors ${
            action.primary ? "bg-ink text-snow hover:bg-indigo" : "border border-ink/15 text-ink hover:border-ink/40"
          }`}
        >
          {action.label}
        </Link>
      </div>
    </article>
  );
}

export function AgendaClient({ data }: { data: AgendaData }) {
  const [kind, setKind] = useState<AgendaKind | "all">("all");
  const [day, setDay] = useState<string | null>(null);

  const match = (it: AgendaItem) => kind === "all" || it.kind === kind;
  const byDay = useMemo(() => {
    const m = new Map<string, AgendaItem[]>();
    for (const d of data.days) m.set(d, []);
    for (const it of data.items) m.get(it.date)?.push(it);
    return m;
  }, [data]);

  const relative = (d: string) => (d === data.today ? "Hari ini" : d === addDays(data.today, 1) ? "Besok" : "");
  const kindWord = kind === "all" ? "" : ` ${KIND[kind].label.toLowerCase()}`;
  const groups = data.days
    .filter((d) => day === null || d === day)
    .map((d) => ({ date: d, items: (byDay.get(d) ?? []).filter(match) }));
  const shown = groups.reduce((n, g) => n + g.items.length, 0);
  const lastDay = data.days[data.days.length - 1];
  const prevStart = addDays(data.start, -data.days.length);
  const canGoBack = data.start > data.today;

  return (
    <>
      <section className="bg-indigo text-snow px-6 md:px-12 pt-10 pb-7">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-5">
          <div>
            <div className="text-xs font-bold tracking-[0.14em] text-volt">JADWAL</div>
            <h1 className="m-0 mt-2.5 mb-2 font-display font-bold text-[32px] md:text-[44px] leading-[1.1] tracking-[-0.02em]">
              Semua jadwal
            </h1>
            <p className="m-0 max-w-[600px] text-snow/80 leading-prose">
              Mabar, kompetisi, liga, dan kelas dalam satu agenda. Pilih hari, lihat yang cocok buat level kamu, lalu daftar.
            </p>
            <Link href="/jadwal" className="inline-block mt-2 text-sm font-semibold text-volt no-underline hover:underline">
              Lihat hasil event sebelumnya →
            </Link>
          </div>

          <div role="group" aria-label="Filter jenis" className="flex flex-wrap gap-2">
            {[{ key: "all" as const, label: "Semua", dot: "" }, ...KINDS].map((k) => {
              const on = kind === k.key;
              const n = k.key === "all" ? data.items.length : data.items.filter((it) => it.kind === k.key).length;
              return (
                <button
                  key={k.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setKind(k.key)}
                  className={`flex items-center gap-2 h-[42px] px-4 rounded-full text-sm font-semibold border transition-colors ${
                    on ? "bg-snow text-ink border-snow" : "bg-transparent text-snow border-snow/30 hover:border-snow/60"
                  }`}
                >
                  {k.dot && <span className={`w-2 h-2 rounded-full ${k.dot}`} aria-hidden="true" />}
                  {k.label}
                  <span className="opacity-70 font-medium">{n}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {canGoBack ? (
              <Link
                href={prevStart > data.today ? `/agenda?mulai=${prevStart}` : "/agenda"}
                aria-label="7 hari sebelumnya"
                className="flex-none w-10 h-10 rounded-full border border-snow/30 text-snow flex items-center justify-center no-underline hover:border-snow/60"
              >
                ‹
              </Link>
            ) : null}
            <div role="group" aria-label="Pilih hari" className="flex-1 min-w-0 grid grid-cols-7 gap-1.5 md:gap-2">
              {data.days.map((d) => {
                const its = (byDay.get(d) ?? []).filter(match);
                const on = day === d;
                const parts = parseDateParts(d);
                const kinds = [...new Set(its.map((it) => it.kind))];
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${formatSessionDay(d)}, ${its.length} jadwal`}
                    onClick={() => setDay(on ? null : d)}
                    className={`flex flex-col items-center gap-1 py-2.5 md:py-3 px-1 rounded-2xl border transition-colors min-w-0 ${
                      on ? "bg-volt text-ink border-volt" : "bg-snow/6 text-snow border-snow/15 hover:border-snow/40"
                    } ${its.length ? "" : "opacity-55"}`}
                  >
                    <span className="text-2xs font-bold tracking-caps opacity-75">{parts.day}</span>
                    <span className="font-display font-bold text-xl md:text-2xl leading-none">{parts.date}</span>
                    <span className="flex gap-1 h-2 items-center">
                      {kinds.map((k) => (
                        <span key={k} className={`w-2 h-2 rounded-full ${KIND[k].dot}`} />
                      ))}
                    </span>
                    <span className="hidden md:block text-2xs opacity-75 truncate max-w-full">
                      {relative(d) || (its.length ? `${its.length} jadwal` : "Kosong")}
                    </span>
                  </button>
                );
              })}
            </div>
            <Link
              href={`/agenda?mulai=${addDays(lastDay, 1)}`}
              aria-label="7 hari berikutnya"
              className="flex-none w-10 h-10 rounded-full border border-snow/30 text-snow flex items-center justify-center no-underline hover:border-snow/60"
            >
              ›
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-[1280px] mx-auto w-full box-border px-6 md:px-10 pt-8 pb-14 flex flex-wrap gap-7 items-start">
        <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-7">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 font-display font-bold text-title">
              {day ? formatSessionDay(day) : `${formatDateShortIndo(data.start)} – ${formatDateShortIndo(lastDay)}`}
            </h2>
            <span className="text-sm text-ink/65">
              {shown} jadwal{kindWord}
            </span>
            {day && (
              <button
                type="button"
                onClick={() => setDay(null)}
                className="ml-auto h-10 px-4 rounded-full border border-ink/15 bg-white text-sm font-medium hover:border-ink/40"
              >
                Tampilkan 7 hari
              </button>
            )}
          </div>

          {shown === 0 && day === null ? (
            <div className="p-6 rounded-panel border border-dashed border-ink/20 text-ink/70 flex flex-col gap-3 items-start">
              <div className="font-display font-bold text-lg text-ink">Belum ada jadwal{kindWord} di minggu ini</div>
              {data.nextDate && (
                <Link href={`/agenda?mulai=${data.nextDate}`} className="font-semibold text-ink">
                  Lihat jadwal berikutnya ({formatDateShortIndo(data.nextDate)}) →
                </Link>
              )}
            </div>
          ) : (
            groups.map((g) => (
              <section key={g.date} aria-label={formatSessionDay(g.date)} className="flex flex-col gap-2.5">
                <div className="flex items-baseline gap-2.5 pb-2 border-b border-ink/8">
                  <h3 className="m-0 font-display font-bold text-title-sm">{formatSessionDay(g.date)}</h3>
                  {relative(g.date) && <span className="text-caption font-semibold text-[#C2381E]">{relative(g.date)}</span>}
                </div>
                {g.items.length === 0 ? (
                  <div className="px-4 py-3 rounded-card border border-dashed border-ink/10 text-sm text-ink/40">
                    Belum ada jadwal{kindWord} di hari ini.
                  </div>
                ) : (
                  g.items.map((it) => <AgendaCard key={it.key} item={it} />)
                )}
              </section>
            ))
          )}
        </div>

        <aside className="flex-[1_1_320px] min-w-0 md:max-w-[400px] flex flex-col gap-4">
          {data.leagues.map((l) => (
            <section key={l.slug} aria-label={`Liga ${l.name}`} className="rounded-[20px] bg-indigo text-snow p-[22px] flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold tracking-[0.12em] text-volt">LIGA BERJALAN</span>
                <span className="text-xs text-snow/70">{l.volumes.length} volume</span>
              </div>
              <h2 className="m-0 font-display font-bold text-title">{l.name}</h2>
              <ol className="list-none m-0 p-0 flex flex-col gap-2.5 text-sm">
                {l.volumes.map((v) => (
                  <li
                    key={v.label}
                    className={`flex items-center gap-2.5 ${v.state === "next" ? "p-2 -mx-2 rounded-tile bg-snow/10 font-semibold" : ""}`}
                  >
                    <span
                      className={`w-[22px] h-[22px] flex-none rounded-full flex items-center justify-center text-2xs font-bold box-border ${
                        v.state === "done" ? "bg-volt text-ink" : v.state === "next" ? "border-2 border-volt" : "border-2 border-snow/30 text-snow/70"
                      }`}
                      aria-hidden="true"
                    >
                      {v.state === "done" ? "✓" : v.label === "Final" ? "F" : v.label.replace("Vol. ", "")}
                    </span>
                    <span className="flex-1">
                      {v.label}
                      {v.state === "next" ? " · berikutnya" : ""}
                    </span>
                    <span className={v.state === "next" ? "" : "text-snow/70"}>
                      {v.date ? (/^\d{4}-\d{2}-\d{2}$/.test(v.date) ? formatDateShortIndo(v.date) : v.date) : "Tanggal menyusul"}
                    </span>
                  </li>
                ))}
              </ol>
              <Link
                href={`/liga/${l.slug}`}
                className="h-[46px] rounded-full bg-volt text-ink font-bold text-sm flex items-center justify-center no-underline hover:brightness-95"
              >
                Lihat klasemen
              </Link>
            </section>
          ))}

          {data.classOpenings.length > 0 && (
            <section aria-label="Kelas buka pendaftaran" className="rounded-[20px] bg-white border border-ink/8 p-[22px] flex flex-col gap-3">
              <div className="flex items-baseline justify-between">
                <h2 className="m-0 font-display font-bold text-xl">Kelas buka pendaftaran</h2>
                <Link href="/kelas" className="text-caption font-semibold">
                  Semua →
                </Link>
              </div>
              {data.classOpenings.map((c) => (
                <Link key={`${c.slug}-${c.startDate}`} href={`/kelas/${c.slug}`} className="flex flex-col gap-1.5 p-3.5 rounded-card bg-snow no-underline text-ink hover:bg-[#F1ECE3]">
                  <span className="flex flex-wrap gap-1.5">
                    <span className={`${pillClass} bg-[#E3F5D9] text-[#2F6B12]`}>{c.category}</span>
                    {c.pins.map((p) => (
                      <span key={p} className={`${pillClass} bg-[#F1ECE3]`}>
                        Pin {p}
                      </span>
                    ))}
                  </span>
                  <span className="font-bold">{c.title}</span>
                  <span className="text-caption text-ink/65">
                    Mulai {formatDateShortIndo(c.startDate)} · {c.sessions} sesi{c.coachName ? ` · Coach ${c.coachName}` : ""}
                  </span>
                  <span className={`text-caption font-semibold ${c.seatsLeft <= 3 ? "text-[#C2381E]" : "text-ink/80"}`}>Sisa {c.seatsLeft} kursi</span>
                </Link>
              ))}
            </section>
          )}

          <section aria-label="Bantuan" className="rounded-[20px] bg-ink text-snow p-[22px] flex flex-col gap-2.5">
            <h2 className="m-0 font-display font-bold text-lg">Bingung pilih yang mana?</h2>
            <p className="m-0 text-sm leading-prose text-snow/70">
              Baru mulai: Mabar with Coach atau kelas Dasar. Udah rutin main: kompetisi dan liga.
            </p>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener"
              className="h-[46px] rounded-full border border-snow/30 text-snow font-semibold text-sm flex items-center justify-center no-underline hover:border-volt hover:text-volt"
            >
              Tanya admin via WhatsApp
            </a>
          </section>
        </aside>
      </div>
    </>
  );
}
