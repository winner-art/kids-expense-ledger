import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";

import { BillsTable } from "@/components/bills-table";
import { FlashBanner } from "@/components/flash-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth";
import { listBills, markAllViewed } from "@/lib/bills";
import { money } from "@/lib/money";
import type { BillFilters, BillsTab, Stats } from "@/lib/types";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const one = (v?: string | string[]) => (typeof v === "string" ? v : "");

const selectClass =
  "flex h-10 rounded-lg border border-input bg-background px-3 py-2 text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm";

function tabHref(tab: BillsTab, f: BillFilters) {
  const params = new URLSearchParams({ tab });
  if (f.status) params.set("status", f.status);
  if (f.period) params.set("period", f.period);
  if (f.keyword) params.set("keyword", f.keyword);
  return `/bills?${params.toString()}`;
}

function statHref(tab: BillsTab, status: "" | "PENDING" | "CONFIRMED", f: BillFilters) {
  const params = new URLSearchParams({ tab });
  if (status) params.set("status", status);
  if (f.period) params.set("period", f.period);
  if (f.keyword) params.set("keyword", f.keyword);
  return `/bills?${params.toString()}`;
}

function StatCard({
  label,
  value,
  sub,
  href,
  active,
}: {
  label: string;
  value: number;
  sub: string;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "card-lift group relative overflow-hidden rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur hover:border-primary/60",
        active && "border-primary/60 brand-gradient-soft",
      )}
    >
      <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-primary/20 transition-colors group-hover:bg-primary/70" />
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-gradient tabular mt-1 text-2xl font-bold">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </Link>
  );
}

export default async function BillsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();

  const tabRaw = one(searchParams.tab);
  const tab: BillsTab = tabRaw === "others" || tabRaw === "family" ? tabRaw : "mine";
  const statusRaw = one(searchParams.status);
  const status: "" | "PENDING" | "CONFIRMED" =
    statusRaw === "PENDING" || statusRaw === "CONFIRMED" ? statusRaw : "";

  const filters: BillFilters = {
    tab,
    status,
    period: one(searchParams.period),
    keyword: one(searchParams.keyword).trim(),
  };

  const data = await listBills(user.id, filters);
  // 走进「对方的开销」就算浏览过对方的记录
  if (tab === "others") await markAllViewed(user.id);

  const rows = tab === "others" ? data.otherBills : tab === "family" ? data.familyBills : data.myBills;
  const stats: Stats = tab === "others" ? data.otherStats : tab === "family" ? data.familyStats : data.myStats;
  const otherName = data.otherUser ? data.otherUser.display_name : "对方用户";

  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  const tabs: { key: BillsTab; label: string }[] = [
    { key: "mine", label: `我的开销（${data.myStats.totalCount}）` },
    { key: "others", label: `${otherName}的开销（${data.otherStats.totalCount}）` },
    { key: "family", label: `全家开销（${data.familyStats.totalCount}）` },
  ];

  const cards = [
    {
      label: "总数",
      value: stats.totalCount,
      sub: `${money(stats.totalCents)} 元`,
      status: "" as const,
    },
    {
      label: "待确认",
      value: stats.pendingCount,
      sub: tab === "mine" ? "等待对方确认" : tab === "others" ? "待你确认" : "双方未核对",
      status: "PENDING" as const,
    },
    {
      label: "已确认",
      value: stats.confirmedCount,
      sub: "双方已核对",
      status: "CONFIRMED" as const,
    },
  ];

  return (
    <>
      <PageHeader title="开销记录">
        <Button asChild>
          <Link href="/bills/new">
            <Plus className="h-4 w-4" />
            记一笔
          </Link>
        </Button>
      </PageHeader>

      <FlashBanner message={flash} type={ft} />

      {tab === "mine" && data.otherStats.pendingCount > 0 ? (
        <Link
          href="/bills?tab=others&status=PENDING"
          className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-[hsl(40_80%_78%)] bg-[hsl(40_90%_95%)] px-4 py-3 text-sm text-[hsl(35_75%_30%)] hover:underline"
        >
          <span>
            {otherName}有 {data.otherStats.pendingCount} 条记录待你确认
          </span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((item) => (
          <Link
            key={item.key}
            href={tabHref(item.key, filters)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm transition-all duration-200",
              tab === item.key
                ? "border-transparent brand-gradient font-medium text-white shadow-md shadow-primary/25"
                : "border-white/70 bg-white/70 text-muted-foreground backdrop-blur hover:border-primary/60",
            )}
          >
            {item.label}
          </Link>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <StatCard
            key={card.label}
            label={card.label}
            value={card.value}
            sub={card.sub}
            href={statHref(tab, card.status, filters)}
            active={filters.status === card.status}
          />
        ))}
      </div>

      <form action="/bills" method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="tab" value={tab} />
        <select name="status" defaultValue={filters.status} className={selectClass}>
          <option value="">全部状态</option>
          <option value="PENDING">待确认</option>
          <option value="CONFIRMED">已确认</option>
        </select>
        <select name="period" defaultValue={filters.period} className={selectClass}>
          <option value="">全部月份</option>
          {data.periods.map((period) => (
            <option key={period} value={period}>
              {period}
            </option>
          ))}
        </select>
        <Input
          name="keyword"
          defaultValue={filters.keyword}
          placeholder="编号 / 类别 / 备注"
          className="min-w-[10rem] flex-1"
        />
        <Button type="submit" variant="outline">
          筛选
        </Button>
        {filters.status || filters.period || filters.keyword ? (
          <Button asChild variant="ghost">
            <Link href={`/bills?tab=${tab}`}>清空</Link>
          </Button>
        ) : null}
      </form>

      <BillsTable bills={rows} tab={tab} />
    </>
  );
}
