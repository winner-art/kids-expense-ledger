import Link from "next/link";
import { notFound } from "next/navigation";

import { confirmBillAction, deleteBillAction } from "@/app/actions/bills";
import { ConfirmForm } from "@/components/confirm-form";
import { FlashBanner } from "@/components/flash-banner";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { getBill, markViewed } from "@/lib/bills";
import { shortTime } from "@/lib/date";
import { ServiceError } from "@/lib/errors";
import { money } from "@/lib/money";
import type { Bill } from "@/lib/types";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function BillDetailPage({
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
    bill = await markViewed(await getBill(id), user.id);
  } catch (error) {
    if (error instanceof ServiceError) notFound();
    throw error;
  }

  const isOwner = bill.created_by_id === user.id;
  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  const viewedText = bill.viewed_at
    ? `${isOwner ? "对方已浏览" : "你已浏览"} · ${shortTime(bill.viewed_at)}`
    : isOwner
      ? "对方还没看过这条记录"
      : "未浏览";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={bill.bill_no}>
        <Button asChild variant="outline" size="sm">
          <Link href="/bills">返回列表</Link>
        </Button>
      </PageHeader>

      <FlashBanner message={flash} type={ft} />

      <div className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-[120px_1fr]">
          <dt className="text-sm text-muted-foreground">月份</dt>
          <dd>{bill.period}</dd>

          <dt className="text-sm text-muted-foreground">开销类别</dt>
          <dd>{bill.category}</dd>

          <dt className="text-sm text-muted-foreground">金额</dt>
          <dd className="tabular text-lg font-semibold">{money(bill.amount_cents)} 元</dd>

          <dt className="text-sm text-muted-foreground">状态</dt>
          <dd>
            <StatusBadge status={bill.status} />
          </dd>

          <dt className="text-sm text-muted-foreground">记录人</dt>
          <dd>{bill.creator_name}</dd>

          <dt className="text-sm text-muted-foreground">确认人</dt>
          <dd>{bill.confirmer_name || "—"}</dd>

          <dt className="text-sm text-muted-foreground">确认时间</dt>
          <dd>{shortTime(bill.confirmed_at)}</dd>

          <dt className="text-sm text-muted-foreground">浏览状态</dt>
          <dd>{viewedText}</dd>

          <dt className="text-sm text-muted-foreground">备注</dt>
          <dd className="whitespace-pre-wrap break-words">{bill.remark || "—"}</dd>

          <dt className="text-sm text-muted-foreground">记录时间</dt>
          <dd>{shortTime(bill.created_at)}</dd>
        </dl>
      </div>

      {isOwner && bill.status === "PENDING" ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/bills/${bill.id}/edit`}>编辑</Link>
          </Button>
          <ConfirmForm action={deleteBillAction} message="确定删除这条记录？">
            <input type="hidden" name="id" value={bill.id} />
            <Button variant="destructive" type="submit">
              删除
            </Button>
          </ConfirmForm>
        </div>
      ) : null}

      {!isOwner && bill.status === "PENDING" ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <ConfirmForm action={confirmBillAction} message="确认这条记录无误？">
            <input type="hidden" name="id" value={bill.id} />
            <Button type="submit">确认这条记录</Button>
          </ConfirmForm>
        </div>
      ) : null}

      {!isOwner && bill.status === "CONFIRMED" ? (
        <p className="mt-4 text-sm text-muted-foreground">
          这条记录属于 {bill.creator_name}，已由你确认，只能查看。
        </p>
      ) : null}
    </div>
  );
}
