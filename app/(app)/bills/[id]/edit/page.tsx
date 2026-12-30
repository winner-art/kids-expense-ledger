import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { updateBillAction } from "@/app/actions/bills";
import { BillForm } from "@/components/bill-form";
import { FlashBanner } from "@/components/flash-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getBill } from "@/lib/bills";
import { ServiceError } from "@/lib/errors";
import { money } from "@/lib/money";
import type { Bill } from "@/lib/types";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function EditBillPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const id = Number(params.id);
  if (!Number.isInteger(id)) notFound();

  let bill: Bill;
  try {
    bill = await getBill(id);
  } catch (error) {
    if (error instanceof ServiceError) notFound();
    throw error;
  }

  if (bill.created_by_id !== user.id) {
    redirect(`/bills?flash=${encodeURIComponent("只能编辑自己创建的开销记录")}&ft=error`);
  }
  if (bill.status !== "PENDING") {
    redirect(`/bills/${id}?flash=${encodeURIComponent("该记录已被确认，不能再编辑")}&ft=error`);
  }

  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="编辑记录">
        <Button asChild variant="outline" size="sm">
          <Link href="/bills">返回列表</Link>
        </Button>
      </PageHeader>
      <FlashBanner message={flash} type={ft} />
      <div className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
        <BillForm
          action={updateBillAction}
          submitLabel="保存修改"
          billId={bill.id}
          initial={{
            period: bill.period,
            category: bill.category,
            amount: money(bill.amount_cents),
            remark: bill.remark || "",
          }}
        />
      </div>
    </div>
  );
}
