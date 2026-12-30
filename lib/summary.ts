import { allBills } from "./bills";
import { listUsers } from "./users";
import type { Bill, Summary, SummaryMode, SummaryScope, User } from "./types";

export function parseScope(value?: string | null): SummaryScope {
  return value === "mine" || value === "other" ? value : "all";
}

function withNames(bill: Bill, names: Map<number, string>): Bill {
  return {
    ...bill,
    creator_name: names.get(bill.created_by_id) || "—",
    confirmer_name: bill.confirmed_by_id ? names.get(bill.confirmed_by_id) || "" : "",
  };
}

export async function getSummary(
  mode: SummaryMode,
  value: string,
  scope: SummaryScope,
  uid: number,
): Promise<Summary> {
  const [all, users] = await Promise.all([allBills(), listUsers()]);

  const scoped =
    scope === "mine"
      ? all.filter((bill) => bill.created_by_id === uid)
      : scope === "other"
        ? all.filter((bill) => bill.created_by_id !== uid)
        : all;

  const inRange = (period: string) =>
    mode === "year" ? period.slice(0, 4) === value : period === value;

  const bills = scoped
    .filter((bill) => inRange(bill.period))
    .sort(
      (a, b) =>
        a.period.localeCompare(b.period) || a.bill_no.localeCompare(b.bill_no),
    );

  const names = new Map<number, string>(
    users.map((user: User) => [user.id, user.display_name] as [number, string]),
  );

  const breakdown: Summary["breakdown"] = {
    PENDING: { count: 0, totalCents: 0 },
    CONFIRMED: { count: 0, totalCents: 0 },
  };

  const categories = new Map<string, { category: string; billCount: number; totalCents: number }>();
  for (const bill of bills) {
    if (breakdown[bill.status]) {
      breakdown[bill.status].count += 1;
      breakdown[bill.status].totalCents += bill.amount_cents;
    }
    if (!categories.has(bill.category)) {
      categories.set(bill.category, { category: bill.category, billCount: 0, totalCents: 0 });
    }
    const item = categories.get(bill.category)!;
    item.billCount += 1;
    item.totalCents += bill.amount_cents;
  }

  const totalCents = bills.reduce((sum, bill) => sum + bill.amount_cents, 0);

  const byCategory = [...categories.values()]
    .map((item) => ({
      ...item,
      share: totalCents ? (item.totalCents / totalCents) * 100 : 0,
    }))
    .sort(
      (a, b) => b.totalCents - a.totalCents || a.category.localeCompare(b.category, "zh-CN"),
    );

  const monthlyMap = new Map<string, { period: string; billCount: number; totalCents: number }>();
  for (const bill of bills) {
    if (!monthlyMap.has(bill.period)) {
      monthlyMap.set(bill.period, { period: bill.period, billCount: 0, totalCents: 0 });
    }
    const row = monthlyMap.get(bill.period)!;
    row.billCount += 1;
    row.totalCents += bill.amount_cents;
  }

  const options =
    mode === "year"
      ? [...new Set(scoped.map((bill) => bill.period.slice(0, 4)))].sort().reverse()
      : [...new Set(scoped.map((bill) => bill.period))].sort().reverse();

  return {
    mode,
    value,
    options,
    monthly: [...monthlyMap.values()].sort((a, b) => b.period.localeCompare(a.period)),
    totalBills: bills.length,
    totalCents,
    breakdown,
    byCategory,
    bills: bills.map((bill) => withNames(bill, names)),
  };
}

export type MemberRow = {
  id: number;
  name: string;
  count: number;
  totalCents: number;
  bills: Bill[];
};

// 按成员分组，供汇总页下钻展示
export function groupByMember(bills: Bill[]): MemberRow[] {
  const map = new Map<number, MemberRow>();
  for (const bill of bills) {
    if (!map.has(bill.created_by_id)) {
      map.set(bill.created_by_id, {
        id: bill.created_by_id,
        name: bill.creator_name || "—",
        count: 0,
        totalCents: 0,
        bills: [],
      });
    }
    const row = map.get(bill.created_by_id)!;
    row.count += 1;
    row.totalCents += bill.amount_cents;
    row.bills.push(bill);
  }
  return [...map.values()].sort((a, b) => b.totalCents - a.totalCents);
}
