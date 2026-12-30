import Link from "next/link";
import { Download } from "lucide-react";

import { FlashBanner } from "@/components/flash-banner";
import { PageHeader } from "@/components/page-header";
import { SummaryDrill, type DrillNode } from "@/components/summary-drill";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { currentMonth } from "@/lib/date";
import { money } from "@/lib/money";
import { getSummary, groupByMember, parseScope } from "@/lib/summary";
import type { SummaryMode, SummaryScope } from "@/lib/types";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const one = (v?: string | string[]) => (typeof v === "string" ? v : "");

const selectClass =
  "flex h-10 rounded-lg border border-input bg-background px-3 py-2 text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm";

export default async function SummaryPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();

  const scope = parseScope(one(searchParams.scope));
  const mode: SummaryMode = one(searchParams.mode) === "month" ? "month" : "year";
  const fallback = mode === "year" ? currentMonth().slice(0, 4) : currentMonth();
  const value = one(searchParams.value) || one(searchParams.month) || fallback;

  let summary = await getSummary(mode, value, scope, user.id);
  if (!summary.options.includes(value) && summary.options.length) {
    summary = await getSummary(mode, summary.options[0], scope, user.id);
  }

  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  const isYear = summary.mode === "year";

  // 下钻节点只带汇总与懒加载地址：年视图按月 → 成员 → 账目；月视图按成员 → 账目
  const nodes: DrillNode[] = isYear
    ? summary.monthly.map((month) => ({
        key: `m-${month.period}`,
        label: month.period,
        count: month.billCount,
        totalCents: month.totalCents,
        url: `/api/summary/drill?level=members&value=${month.period}&scope=${scope}`,
      }))
    : groupByMember(summary.bills).map((member) => ({
        key: `u-${member.id}`,
        label: member.name,
        count: member.count,
        totalCents: member.totalCents,
        url: `/api/summary/drill?level=bills&value=${summary.value}&scope=${scope}&uid=${member.id}`,
      }));

  const monthValue = isYear ? currentMonth() : summary.value;
  const yearValue = isYear ? summary.value : summary.value.slice(0, 4);

  const modeHref = (target: SummaryMode) =>
    `/summary?mode=${target}&value=${target === "year" ? yearValue : monthValue}&scope=${scope}`;
  const scopeHref = (target: SummaryScope) =>
    `/summary?mode=${summary.mode}&value=${summary.value}&scope=${target}`;
  const exportHref = (group: "category" | "detail") =>
    `/api/export?mode=${summary.mode}&value=${summary.value}&scope=${scope}&group=${group}`;

  const scopeTabs: { key: SummaryScope; label: string }[] = [
    { key: "mine", label: "我的开销" },
    { key: "other", label: "对方的开销 · 只读" },
    { key: "all", label: "全家开销 · 只读" },
  ];

  return (
    <>
      <PageHeader title="开销汇总">
        <Button asChild variant="outline" size="sm">
          <Link href={exportHref("category")}>
            <Download className="h-4 w-4" />
            按类别 CSV
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={exportHref("detail")}>
            <Download className="h-4 w-4" />
            明细 CSV
          </Link>
        </Button>
      </PageHeader>

      <FlashBanner message={flash} type={ft} />

      <div className="mb-3 flex flex-wrap gap-2">
        {(["month", "year"] as const).map((target) => (
          <Link
            key={target}
            href={modeHref(target)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm transition-all duration-200",
              summary.mode === target
                ? "border-transparent brand-gradient font-medium text-white shadow-md shadow-primary/25"
                : "border-white/70 bg-white/70 text-muted-foreground backdrop-blur hover:border-primary/60",
            )}
          >
            {target === "month" ? "按月汇总" : "按年汇总"}
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {scopeTabs.map((item) => (
          <Link
            key={item.key}
            href={scopeHref(item.key)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm transition-all duration-200",
              scope === item.key
                ? "border-transparent brand-gradient font-medium text-white shadow-md shadow-primary/25"
                : "border-white/70 bg-white/70 text-muted-foreground backdrop-blur hover:border-primary/60",
            )}
          >
            {item.label}
          </Link>
        ))}
      </div>

      <form action="/summary" method="get" className="mb-4 flex items-center gap-2">
        <input type="hidden" name="scope" value={scope} />
        <input type="hidden" name="mode" value={mode} />
        <select name="value" defaultValue={summary.value} className={selectClass}>
          {(summary.options.length ? summary.options : [summary.value]).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          查看
        </Button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card-lift rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur">
          <div className="text-xs text-muted-foreground">记录笔数</div>
          <div className="text-gradient tabular mt-1 text-2xl font-bold">{summary.totalBills}</div>
          <div className="text-xs text-muted-foreground">{summary.value}</div>
        </div>
        <div className="card-lift rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur">
          <div className="text-xs text-muted-foreground">总金额</div>
          <div className="text-gradient tabular mt-1 text-2xl font-bold">{money(summary.totalCents)}</div>
          <div className="text-xs text-muted-foreground">元</div>
        </div>
        <div className="card-lift rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur">
          <div className="text-xs text-muted-foreground">待确认</div>
          <div className="text-gradient tabular mt-1 text-2xl font-bold">{summary.breakdown.PENDING.count}</div>
          <div className="text-xs text-muted-foreground">{money(summary.breakdown.PENDING.totalCents)} 元</div>
        </div>
        <div className="card-lift rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur">
          <div className="text-xs text-muted-foreground">已确认</div>
          <div className="text-gradient tabular mt-1 text-2xl font-bold">
            {summary.breakdown.CONFIRMED.count}
          </div>
          <div className="text-xs text-muted-foreground">{money(summary.breakdown.CONFIRMED.totalCents)} 元</div>
        </div>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
          <h2 className="mb-3 text-sm font-semibold">状态分布</h2>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>状态</TableHead>
                <TableHead className="text-right">笔数</TableHead>
                <TableHead className="text-right">金额(元)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="hover:bg-transparent">
                <TableCell>
                  <span className="inline-flex items-center rounded-full bg-[hsl(40_90%_93%)] px-2.5 py-0.5 text-xs font-medium text-[hsl(35_80%_32%)]">
                    待确认
                  </span>
                </TableCell>
                <TableCell className="tabular text-right">{summary.breakdown.PENDING.count}</TableCell>
                <TableCell className="tabular text-right">
                  {money(summary.breakdown.PENDING.totalCents)}
                </TableCell>
              </TableRow>
              <TableRow className="hover:bg-transparent">
                <TableCell>
                  <span className="inline-flex items-center rounded-full bg-[hsl(160_60%_93%)] px-2.5 py-0.5 text-xs font-medium text-[hsl(162_70%_24%)]">
                    已确认
                  </span>
                </TableCell>
                <TableCell className="tabular text-right">{summary.breakdown.CONFIRMED.count}</TableCell>
                <TableCell className="tabular text-right">
                  {money(summary.breakdown.CONFIRMED.totalCents)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <div className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
          <h2 className="mb-1 text-sm font-semibold">类别占比</h2>
          {summary.byCategory.length ? (
            <div className="divide-y">
              {summary.byCategory.map((row) => (
                <div key={row.category} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{row.category}</span>
                    <span className="tabular text-xs text-muted-foreground">
                      {money(row.totalCents)} 元 · {row.billCount} 笔
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="brand-gradient h-full rounded-full"
                        style={{ width: `${row.share.toFixed(1)}%` }}
                      />
                    </div>
                    <span className="tabular w-12 text-right text-xs text-muted-foreground">
                      {row.share.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {summary.value} 没有记录
            </p>
          )}
        </div>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-semibold">{isYear ? "按月明细" : "成员明细"}</h2>
        <span className="text-xs text-muted-foreground">
          {isYear ? "点月份展开成员" : "点成员展开账目"}
        </span>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-sm backdrop-blur">
        <SummaryDrill
          nodes={nodes}
          emptyText={isYear ? `${summary.value} 年还没有记录` : `${summary.value} 没有记录`}
        />
      </div>
    </>
  );
}
