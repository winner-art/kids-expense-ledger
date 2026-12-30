"use client";

import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/submit-button";
import { CATEGORIES } from "@/lib/constants";
import type { BillFormState } from "@/lib/types";

export type BillFormInitial = {
  period: string;
  category: string;
  amount: string;
  remark: string;
};

const selectClass =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm";

export function BillForm({
  action,
  initial,
  submitLabel,
  billId,
}: {
  action: (state: BillFormState, formData: FormData) => Promise<BillFormState>;
  initial: BillFormInitial;
  submitLabel: string;
  billId?: number;
}) {
  const [state, formAction] = useFormState(action, { error: null });

  return (
    <form action={formAction} className="space-y-5">
      {billId ? <input type="hidden" name="id" value={billId} /> : null}
      {state.error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="period">月份</Label>
          <Input
            id="period"
            type="month"
            name="period"
            defaultValue={initial.period}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="category">开销类别</Label>
          <select id="category" name="category" className={selectClass} defaultValue={initial.category} required>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="amount">金额（元）</Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          placeholder="例如 68.50"
          defaultValue={initial.amount}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="remark">备注</Label>
        <Textarea
          id="remark"
          name="remark"
          rows={3}
          maxLength={500}
          placeholder="买了什么，可选"
          defaultValue={initial.remark}
        />
      </div>

      <div className="flex justify-end">
        <SubmitButton className="w-full sm:w-auto">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
