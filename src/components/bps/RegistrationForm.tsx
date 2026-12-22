"use client";

import { useActionState, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { BPS, type BpsCategoryKey, type BpsEditionKey } from "@/content/bps2027";
import {
  EDITION_STATE_LABEL,
  categoryLabel,
  editionState,
  editionsLabel,
  levelsFor,
  modelsFor,
  pairLabel,
  quotaKey,
  rupiah,
  totalFee,
  validateRegistration,
  whatsappConfirmUrl,
  type BpsErrors,
  type BpsPlayerInput,
  type BpsQuotaCounts,
  type BpsRegistrationInput,
} from "@/lib/bps";
import { submitBpsRegistration, type BpsSubmitState } from "@/app/bps/actions";

const input =
  "w-full rounded-tile border border-indigo/15 bg-white px-3.5 py-3 text-input text-indigo placeholder:text-indigo/35 outline-none focus:border-coral focus:ring-2 focus:ring-coral/25 aria-[invalid=true]:border-[#D9441F]";
const label = "block text-sm font-semibold text-indigo mb-1.5";

function FieldError({ msg, id }: { msg?: string; id: string }) {
  if (!msg) return null;
  return (
    <p id={id} className="mt-1.5 text-caption font-medium text-[#D9441F]">
      {msg}
    </p>
  );
}

/** Downscale a photo in the browser until it fits under `maxBytes` (JPEG). Screenshots stay sharp enough to read. */
async function compressImage(file: File, maxBytes: number): Promise<File> {
  if (file.size <= maxBytes && ["image/jpeg", "image/webp"].includes(file.type)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  let maxSide = 1800;
  let quality = 0.82;
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= maxBytes) return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    maxSide = Math.round(maxSide * 0.8);
    quality = Math.max(0.6, quality - 0.06);
  }
  return file;
}

function readInput(fd: FormData): BpsRegistrationInput {
  const s = (k: string) => String(fd.get(k) ?? "");
  const player = (i: number): BpsPlayerInput => ({
    fullName: s(`p${i}.fullName`).trim(),
    jerseyName: s(`p${i}.jerseyName`).trim().toUpperCase(),
    whatsapp: s(`p${i}.whatsapp`),
    instagram: s(`p${i}.instagram`),
    jerseyModel: s(`p${i}.jerseyModel`),
    jerseySize: s(`p${i}.jerseySize`),
    level: s(`p${i}.level`),
    experience: ((v) => (v === "yes" || v === "no" ? v : ""))(s(`p${i}.experience`)),
    experienceDetail: s(`p${i}.experienceDetail`).trim(),
  });
  const c = s("category");
  return {
    editions: fd.getAll("editions").map(String) as BpsEditionKey[],
    category: c === "men" || c === "women" ? c : "",
    teamName: s("teamName").trim(),
    players: [player(0), player(1)],
    agree: fd.get("agree") === "on",
  };
}

function PlayerFields({ i, errors, editions, category }: { i: 0 | 1; errors: BpsErrors; editions: BpsEditionKey[]; category: BpsCategoryKey | "" }) {
  const [experience, setExperience] = useState<"" | "yes" | "no">("");
  const [jerseyName, setJerseyName] = useState("");
  const f = (k: string) => `p${i}.${k}`;
  const err = (k: string) => errors[f(k)];
  const a11y = (k: string) => ({ "aria-invalid": err(k) ? true : undefined, "aria-describedby": err(k) ? `${f(k)}-err` : undefined });
  const levels = levelsFor(editions);
  const models = modelsFor(category);
  const max = BPS.jersey.nameMaxLength;

  return (
    <fieldset className="rounded-panel border border-indigo/10 bg-snow p-4 sm:p-5">
      <legend className="px-2 font-display text-lg font-bold text-indigo">{i + 4}. Pemain {i + 1}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div className="col-span-2">
          <label className={label} htmlFor={f("fullName")}>Nama lengkap</label>
          <input id={f("fullName")} name={f("fullName")} className={input} autoComplete={i === 0 ? "name" : "off"} maxLength={60} {...a11y("fullName")} />
          <FieldError id={`${f("fullName")}-err`} msg={err("fullName")} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className={label} htmlFor={f("jerseyName")}>
            Nama di jersey <span className="font-normal text-indigo/55">({jerseyName.length}/{max})</span>
          </label>
          <input
            id={f("jerseyName")}
            name={f("jerseyName")}
            className={`${input} uppercase tracking-wide`}
            maxLength={max}
            value={jerseyName}
            onChange={(e) => setJerseyName(e.target.value.toUpperCase().replace(/[^A-Z0-9 .'-]/g, ""))}
            placeholder="MIS. ANDI"
            {...a11y("jerseyName")}
          />
          <FieldError id={`${f("jerseyName")}-err`} msg={err("jerseyName")} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className={label} htmlFor={f("whatsapp")}>No. WhatsApp</label>
          <input id={f("whatsapp")} name={f("whatsapp")} className={input} inputMode="tel" autoComplete={i === 0 ? "tel" : "off"} placeholder="0812…" maxLength={20} {...a11y("whatsapp")} />
          <FieldError id={`${f("whatsapp")}-err`} msg={err("whatsapp")} />
        </div>
        <div className="col-span-2">
          <label className={label} htmlFor={f("instagram")}>Username Instagram</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo/40">@</span>
            <input id={f("instagram")} name={f("instagram")} className={`${input} pl-8`} autoCapitalize="none" autoCorrect="off" maxLength={40} {...a11y("instagram")} />
          </div>
          <FieldError id={`${f("instagram")}-err`} msg={err("instagram")} />
        </div>
        <div>
          <label className={label} htmlFor={f("jerseyModel")}>Model</label>
          <select id={f("jerseyModel")} name={f("jerseyModel")} className={input} defaultValue="" {...a11y("jerseyModel")}>
            <option value="" disabled>Pilih model</option>
            {models.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
          <FieldError id={`${f("jerseyModel")}-err`} msg={err("jerseyModel")} />
        </div>
        <div>
          <label className={label} htmlFor={f("jerseySize")}>Ukuran</label>
          <select id={f("jerseySize")} name={f("jerseySize")} className={input} defaultValue="" {...a11y("jerseySize")}>
            <option value="" disabled>Pilih ukuran</option>
            {BPS.jersey.sizes.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <FieldError id={`${f("jerseySize")}-err`} msg={err("jerseySize")} />
        </div>
        <div className="col-span-2">
          <label className={label} htmlFor={f("level")}>Level saat ini</label>
          <select id={f("level")} name={f("level")} className={input} defaultValue="" {...a11y("level")}>
            <option value="" disabled>Pilih level</option>
            {levels.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <FieldError id={`${f("level")}-err`} msg={err("level")} />
        </div>
        <div className="col-span-2">
          <span className={label} id={`${f("experience")}-label`}>Pernah ikut turnamen padel?</span>
          <div className="flex gap-2" role="radiogroup" aria-labelledby={`${f("experience")}-label`}>
            {(["yes", "no"] as const).map((v) => (
              <label
                key={v}
                className={`flex-1 cursor-pointer rounded-tile border px-4 py-3 text-center text-input font-semibold transition ${experience === v ? "border-coral bg-coral text-white" : "border-indigo/15 bg-white text-indigo"}`}
              >
                <input type="radio" name={f("experience")} value={v} className="sr-only" checked={experience === v} onChange={() => setExperience(v)} />
                {v === "yes" ? "Pernah" : "Belum"}
              </label>
            ))}
          </div>
          <FieldError id={`${f("experience")}-err`} msg={err("experience")} />
          {experience === "yes" && (
            <div className="mt-3">
              <label className={label} htmlFor={f("experienceDetail")}>Sebutkan turnamen & hasilnya</label>
              <textarea id={f("experienceDetail")} name={f("experienceDetail")} rows={2} maxLength={300} className={input} placeholder="Mis. Fun Match Okt 2026, fase grup" {...a11y("experienceDetail")} />
              <FieldError id={`${f("experienceDetail")}-err`} msg={err("experienceDetail")} />
            </div>
          )}
        </div>
      </div>
    </fieldset>
  );
}

function Success({ state, onAgain }: { state: Extract<BpsSubmitState, { ok: true }>; onAgain: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Block body on purpose: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup function.
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  return (
    <div ref={ref} className="scroll-mt-24 rounded-panel bg-indigo p-6 text-snow sm:p-8" role="status">
      <div className="inline-flex rounded-full bg-yellow px-3 py-1 text-xs font-bold uppercase tracking-caps text-indigo">Pendaftaran terkirim</div>
      <h3 className="mt-4 font-display text-3xl font-bold leading-tight">Terima kasih, {pairLabel(state.teamName, state.players)}!</h3>
      <p className="mt-3 text-snow/80">
        Data & bukti transfer kalian sudah kami terima. Panitia akan cek dan mengonfirmasi lewat WhatsApp. Biar lebih cepat, kirim konfirmasi sekarang:
      </p>
      <dl className="mt-5 grid gap-3 rounded-card bg-white/5 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-snow/55">Kode pendaftaran</dt><dd className="font-display text-xl font-bold text-yellow">{state.code}</dd></div>
        <div><dt className="text-snow/55">Total transfer</dt><dd className="font-display text-xl font-bold">{rupiah(state.amount)}</dd></div>
        <div><dt className="text-snow/55">Kategori</dt><dd className="font-semibold">{categoryLabel(state.category)}</dd></div>
        <div><dt className="text-snow/55">Edisi</dt><dd className="font-semibold">{editionsLabel(state.editions)}</dd></div>
      </dl>
      <a
        href={whatsappConfirmUrl(state)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 py-4 text-base font-bold text-[#0b3d1f] shadow-lg"
      >
        <WhatsAppGlyph className="h-5 w-5" /> Konfirmasi via WhatsApp
      </a>
      <button type="button" onClick={onAgain} className="mt-3 w-full rounded-full border border-white/20 px-6 py-3 text-sm font-semibold text-snow/85">
        Daftarkan pasangan lain
      </button>
    </div>
  );
}

export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.5-.3Z" />
    </svg>
  );
}

/** With a single edition open there's nothing to choose: start with it ticked. */
const INITIAL_EDITIONS: BpsEditionKey[] = (() => {
  const open = BPS.editions.filter((e) => e.status === "open");
  return open.length === 1 ? [open[0].key] : [];
})();

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(text).then(() => {
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      })}
      className="ml-2 rounded-full bg-white/10 px-2.5 py-0.5 align-middle text-2xs font-bold uppercase tracking-tag text-snow"
    >
      {done ? "Tersalin" : "Salin"}
    </button>
  );
}

export function RegistrationForm({ counts }: { counts: BpsQuotaCounts }) {
  const [state, formAction, pending] = useActionState(submitBpsRegistration, null);
  const [editions, setEditions] = useState<BpsEditionKey[]>(INITIAL_EDITIONS);
  const [category, setCategory] = useState<BpsCategoryKey | "">("");
  const [clientErrors, setClientErrors] = useState<BpsErrors>({});
  const [proof, setProof] = useState<{ file: File; preview: string } | null>(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [dismissed, setDismissed] = useState<BpsSubmitState | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const serverErrors = state && !state.ok && state !== dismissed ? state.errors : {};
  const errors = { ...serverErrors, ...clientErrors };
  const message = state && !state.ok && state !== dismissed ? state.message : Object.keys(clientErrors).length ? "Ada isian yang perlu dicek lagi." : "";

  const editionInfo = useMemo(
    () =>
      BPS.editions.map((e) => ({
        e,
        state: category ? editionState(e, counts, category) : editionState(e, counts),
        filled: category ? (counts[quotaKey(e.key, category)] ?? 0) : null,
      })),
    [counts, category],
  );

  // A pick that became unavailable after switching category doesn't count (its checkbox is disabled and isn't submitted).
  const picked = editions.filter((k) => editionInfo.find((x) => x.e.key === k)?.state === "open");

  useEffect(() => {
    if (!Object.keys(errors).length) return;
    const first = formRef.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-error=true]");
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scroll once per submit result
  }, [state, clientErrors]);

  if (state?.ok && state !== dismissed) {
    return (
      <Success
        state={state}
        onAgain={() => {
          setDismissed(state);
          setEditions(INITIAL_EDITIONS);
          setCategory("");
          setProof(null);
          setClientErrors({});
          setFormKey((k) => k + 1);
        }}
      />
    );
  }

  const total = totalFee(picked.length);

  async function onProof(file: File | undefined) {
    if (!file) return setProof(null);
    setProofBusy(true);
    try {
      const small = await compressImage(file, BPS.registration.proofMaxBytes);
      setProof({ file: small, preview: URL.createObjectURL(small) });
      setClientErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== "proof")));
    } finally {
      setProofBusy(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("proofPicker");
    const errs = validateRegistration(readInput(fd), counts);
    if (!proof) errs.proof = "Upload bukti transfer.";
    else if (proof.file.size > BPS.registration.proofMaxBytes) errs.proof = "Foto terlalu besar, coba foto lain atau screenshot.";
    setDismissed(state);
    setClientErrors(errs);
    if (Object.keys(errs).length) return;
    fd.set("proof", proof!.file);
    startTransition(() => formAction(fd));
  }

  return (
    <form key={formKey} ref={formRef} onSubmit={onSubmit} noValidate className="space-y-6">
      {/* honeypot */}
      <div className="hidden" aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <section aria-labelledby="f-cat" data-error={errors.category ? true : undefined}>
        <h3 id="f-cat" className={label}>1. Kategori</h3>
        <div className="grid grid-cols-2 gap-2">
          {BPS.categories.map((c) => (
            <label key={c.key} className={`cursor-pointer rounded-card border-2 px-4 py-4 text-center transition ${category === c.key ? "border-coral bg-coral/10" : "border-indigo/10 bg-white"}`}>
              <input type="radio" name="category" value={c.key} className="sr-only" checked={category === c.key} onChange={() => setCategory(c.key)} />
              <span className="block font-display text-lg font-bold text-indigo">{c.short}</span>
              <span className="block text-caption text-indigo/60">Doubles</span>
            </label>
          ))}
        </div>
        <FieldError id="category-err" msg={errors.category} />
      </section>

      <section aria-labelledby="f-ed" data-error={errors.editions ? true : undefined}>
        <h3 id="f-ed" className={label}>
          2. Edisi yang diikuti
          {BPS.editions.filter((e) => e.status === "open").length > 1 && <span className="font-normal text-indigo/55"> (boleh lebih dari satu)</span>}
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {editionInfo
            .filter(({ e }) => e.status === "open")
            .map(({ e, state: st, filled }) => {
              const on = picked.includes(e.key);
              const disabled = st !== "open";
              return (
                <label
                  key={e.key}
                  className={`flex items-start gap-3 rounded-card border-2 p-3.5 transition ${disabled ? "cursor-not-allowed border-indigo/5 bg-indigo/[0.03] opacity-60" : on ? "cursor-pointer border-coral bg-coral/10" : "cursor-pointer border-indigo/10 bg-white"}`}
                >
                  <input
                    type="checkbox"
                    name="editions"
                    value={e.key}
                    disabled={disabled}
                    checked={on}
                    onChange={() => setEditions((cur) => (cur.includes(e.key) ? cur.filter((k) => k !== e.key) : [...cur, e.key]))}
                    className="mt-1 h-5 w-5 flex-none accent-coral"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-indigo">{e.label} · {e.dateLabel}</span>
                    <span className="block text-caption text-indigo/65">{e.levelLabel}</span>
                    <span className={`mt-1 inline-block text-2xs font-bold uppercase tracking-tag ${st === "open" ? "text-win" : "text-[#D9441F]"}`}>
                      {st === "open" && filled !== null ? `${filled}/${e.quota} terisi` : EDITION_STATE_LABEL[st]}
                    </span>
                  </span>
                </label>
              );
            })}
        </div>
        {editionInfo.some(({ e }) => e.status !== "open") && (
          <p className="mt-2 text-caption text-indigo/60">
            Segera dibuka: {editionInfo.filter(({ e }) => e.status !== "open").map(({ e }) => e.label.replace(" · Grand Final", "")).join(", ")}.
          </p>
        )}
        <FieldError id="editions-err" msg={errors.editions} />
      </section>

      <div>
        <label className={label} htmlFor="teamName">3. Nama tim <span className="font-normal text-indigo/55">(opsional)</span></label>
        <input id="teamName" name="teamName" className={input} maxLength={40} placeholder="Mis. Smash Bros" aria-invalid={errors.teamName ? true : undefined} />
        <FieldError id="teamName-err" msg={errors.teamName} />
      </div>

      <PlayerFields i={0} errors={errors} editions={picked} category={category} />
      <PlayerFields i={1} errors={errors} editions={picked} category={category} />

      <section aria-labelledby="f-pay" className="rounded-panel bg-indigo p-5 text-snow sm:p-6" data-error={errors.proof ? true : undefined}>
        <h3 id="f-pay" className="font-display text-lg font-bold">6. Pembayaran</h3>
        <div className="mt-3 flex items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div className="text-sm text-snow/70">
            {picked.length ? `${rupiah(BPS.fee.perPerson * 2)} × ${picked.length} edisi` : "Pilih edisi dulu"}
          </div>
          <div className="text-right">
            <div className="text-2xs uppercase tracking-caps text-snow/55">Total transfer</div>
            <div className="font-display text-3xl font-bold text-yellow" aria-live="polite">{rupiah(total)}</div>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-snow/55">Bank</dt><dd className="font-semibold">{BPS.bank.name}</dd>
          <dt className="self-center text-snow/55">No. rekening</dt>
          <dd className="font-display text-lg font-bold tracking-wide">
            {BPS.bank.number}
            <CopyButton text={BPS.bank.number} />
          </dd>
          <dt className="text-snow/55">Atas nama</dt><dd className="font-semibold">{BPS.bank.holder}</dd>
        </dl>
        <label htmlFor="proofPicker" className="mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-white/25 p-5 text-center hover:border-yellow">
          {proof ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview
            <img src={proof.preview} alt="Pratinjau bukti transfer" className="max-h-56 rounded-tile object-contain" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-9 w-9 text-yellow" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" />
              <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          )}
          <span className="font-semibold">{proofBusy ? "Memproses foto…" : proof ? "Ganti bukti transfer" : "Upload bukti transfer"}</span>
          <span className="text-caption text-snow/55">Foto atau screenshot, JPG/PNG</span>
          <input id="proofPicker" name="proofPicker" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => onProof(e.target.files?.[0])} />
        </label>
        {errors.proof && <p className="mt-2 text-caption font-medium text-coral-pale">{errors.proof}</p>}
      </section>

      <div data-error={errors.agree ? true : undefined}>
        <label className="flex cursor-pointer items-start gap-3 rounded-card border border-indigo/10 bg-white p-4">
          <input type="checkbox" name="agree" className="mt-0.5 h-5 w-5 flex-none accent-coral" />
          <span className="text-sm text-indigo">{BPS.registration.agreement}</span>
        </label>
        <FieldError id="agree-err" msg={errors.agree} />
      </div>

      {message && (
        <p className="rounded-card bg-[#D9441F]/10 px-4 py-3 text-sm font-semibold text-[#D9441F]" role="alert">
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || proofBusy}
        className="w-full rounded-full bg-coral px-6 py-4 font-display text-lg font-bold text-white shadow-[0_10px_30px_-10px_rgba(255,90,60,0.7)] transition hover:brightness-105 disabled:opacity-60"
      >
        {pending ? "Mengirim…" : picked.length ? `Kirim pendaftaran · ${rupiah(total)}` : "Kirim pendaftaran"}
      </button>
      <p className="text-center text-caption text-indigo/55">{BPS.registration.deadlineNote}</p>
    </form>
  );
}
