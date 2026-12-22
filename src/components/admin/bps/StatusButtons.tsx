"use client";

import { useState, useTransition } from "react";
import { toast } from "@/components/ui/Toast";
import { setBpsStatus } from "@/app/admin/bps/actions";
import type { BpsStatus } from "@/lib/server/bps";

const LABEL: Record<BpsStatus, string> = { pending: "Pending", verified: "Verifikasi", rejected: "Tolak" };
const DONE: Record<BpsStatus, string> = { pending: "Dikembalikan ke pending.", verified: "Pembayaran diverifikasi.", rejected: "Pendaftaran ditolak, slot dibuka lagi." };

export function StatusButtons({ id, status, note }: { id: string; status: BpsStatus; note: string }) {
  const [pending, start] = useTransition();
  const [askReject, setAskReject] = useState(false);
  const [reason, setReason] = useState(note);

  const run = (next: BpsStatus, n = note) =>
    start(async () => {
      const ok = toast.result(await setBpsStatus(id, next, n), DONE[next]);
      if (ok) setAskReject(false);
    });

  if (askReject)
    return (
      <div className="flex w-full flex-col gap-2">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Alasan (opsional), mis. bukti transfer tidak sesuai"
          className="w-full rounded-tile border border-snow/15 bg-ink-2 px-3 py-2 text-sm text-snow"
          maxLength={300}
          autoFocus
        />
        <div className="flex gap-2">
          <button type="button" className="btn btn-danger" disabled={pending} onClick={() => run("rejected", reason)}>
            {pending ? "Menyimpan…" : "Tolak pendaftaran"}
          </button>
          <button type="button" className="btn" disabled={pending} onClick={() => setAskReject(false)}>Batal</button>
        </div>
      </div>
    );

  return (
    <div className="flex flex-wrap gap-2">
      {status !== "verified" && (
        <button type="button" className="btn btn-coral" disabled={pending} onClick={() => run("verified")}>{pending ? "…" : LABEL.verified}</button>
      )}
      {status !== "pending" && (
        <button type="button" className="btn" disabled={pending} onClick={() => run("pending")}>{LABEL.pending}</button>
      )}
      {status !== "rejected" && (
        <button type="button" className="btn btn-danger" disabled={pending} onClick={() => setAskReject(true)}>{LABEL.rejected}</button>
      )}
    </div>
  );
}
