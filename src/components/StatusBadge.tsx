import { BILL_STATUS, type BillStatus } from "@/lib/constants";

const STYLES: Record<BillStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-600 ring-slate-200",
  SUBMITTED: "bg-amber-50 text-amber-700 ring-amber-200",
  MERGED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

export function StatusBadge({ status }: { status: string }) {
  const key = status as BillStatus;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        STYLES[key] || STYLES.DRAFT
      }`}
    >
      {BILL_STATUS[key] || status}
    </span>
  );
}
