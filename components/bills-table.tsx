import Link from "next/link";

import { confirmBillAction, deleteBillAction } from "@/app/actions/bills";
import { ConfirmForm } from "@/components/confirm-form";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { money } from "@/lib/money";
import type { Bill, BillsTab } from "@/lib/types";

function Seen({ bill }: { bill: Bill }) {
  return bill.viewed_at ? (
    <Badge variant="success" className="text-[11px]">
      已浏览
    </Badge>
  ) : (
    <Badge variant="muted" className="text-[11px]">
      未浏览
    </Badge>
  );
}

function Ops({ bill, tab }: { bill: Bill; tab: BillsTab }) {
  if (tab === "mine" && bill.status === "PENDING") {
    return (
      <div className="flex items-center justify-end gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={`/bills/${bill.id}/edit`}>编辑</Link>
        </Button>
        <ConfirmForm action={deleteBillAction} message="确定删除这条记录？">
          <input type="hidden" name="id" value={bill.id} />
          <Button size="sm" variant="destructive" type="submit">
            删除
          </Button>
        </ConfirmForm>
      </div>
    );
  }
  if (tab === "others" && bill.status === "PENDING") {
    return (
      <ConfirmForm action={confirmBillAction} message="确认这条记录无误？" className="flex justify-end">
        <input type="hidden" name="id" value={bill.id} />
        <Button size="sm" type="submit">
          确认
        </Button>
      </ConfirmForm>
    );
  }
  return <span className="text-xs text-muted-foreground">—</span>;
}

export function BillsTable({ bills, tab }: { bills: Bill[]; tab: BillsTab }) {
  if (!bills.length) {
    return (
      <div className="rounded-2xl border border-dashed bg-card/60 px-4 py-12 text-center text-sm text-muted-foreground">
        这里还没有记录
      </div>
    );
  }

  return (
    <>
      {/* 桌面端表格 */}
      <div className="hidden overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-sm backdrop-blur md:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>编号</TableHead>
              <TableHead>月份</TableHead>
              <TableHead>类别</TableHead>
              <TableHead className="text-right">金额(元)</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>确认人</TableHead>
              <TableHead>备注</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bills.map((bill) => (
              <TableRow key={bill.id}>
                <TableCell className="font-medium">
                  <Link href={`/bills/${bill.id}`} className="text-primary hover:underline">
                    {bill.bill_no}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{bill.period}</TableCell>
                <TableCell>{bill.category}</TableCell>
                <TableCell className="tabular text-right font-medium">
                  {money(bill.amount_cents)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={bill.status} />
                    {tab === "mine" ? <Seen bill={bill} /> : null}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{bill.confirmer_name || "—"}</TableCell>
                <TableCell
                  className="max-w-[14rem] truncate text-muted-foreground"
                  title={bill.remark || ""}
                >
                  {bill.remark || "—"}
                </TableCell>
                <TableCell>
                  <Ops bill={bill} tab={tab} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* 移动端卡片 */}
      <div className="space-y-3 md:hidden">
        {bills.map((bill) => (
          <div key={bill.id} className="card-lift rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/bills/${bill.id}`} className="font-semibold text-primary">
                {bill.bill_no}
              </Link>
              <div className="flex items-center gap-1.5">
                <StatusBadge status={bill.status} />
                {tab === "mine" ? <Seen bill={bill} /> : null}
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">类别</dt>
                <dd>{bill.category}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">月份</dt>
                <dd className="text-muted-foreground">{bill.period}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">金额</dt>
                <dd className="tabular font-medium">{money(bill.amount_cents)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">确认人</dt>
                <dd className="text-muted-foreground">{bill.confirmer_name || "—"}</dd>
              </div>
            </dl>
            {bill.remark ? (
              <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{bill.remark}</p>
            ) : null}
            {bill.status === "PENDING" && tab !== "family" ? (
              <div className="mt-3 border-t pt-3">
                <Ops bill={bill} tab={tab} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}
