"use client";

import { ActionForm } from "@/components/admin/ActionForm";
import { setClassParticipantPaid } from "@/app/admin/kelas/finance-actions";

/** Small "Tandai lunas" / "Batalkan" link next to a class participant's payment status. */
export function PaymentToggle({ participantId, status }: { participantId: string; status: string }) {
  if (status !== "paid" && status !== "pending") return null;
  const paid = status === "paid";
  return (
    <ActionForm action={setClassParticipantPaid} successText={paid ? "Pembayaran dibatalkan" : "Ditandai lunas"} className="inline-flex">
      <input type="hidden" name="participant_id" value={participantId} />
      <input type="hidden" name="paid" value={paid ? "0" : "1"} />
      <button type="submit" className="bg-transparent border-none p-0 text-[11px] font-semibold text-snow/60 hover:text-volt underline cursor-pointer">
        {paid ? "Batalkan" : "Tandai lunas"}
      </button>
    </ActionForm>
  );
}
