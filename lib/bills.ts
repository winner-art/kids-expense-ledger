import { cache } from "react";
import { ServiceError } from "./errors";
import { isValidPeriod } from "./date";
import { yuanToCents } from "./money";
import { q, rest } from "./supabase";
import type { Bill, BillFilters, BillsPageData, Stats, User } from "./types";
import { listUsers } from "./users";

const BILL_SELECT = q([
  ["select", "*"],
  ["order", "period.desc"],
  ["order", "bill_no.desc"],
]);

// 账单总量很小，一次取全量后在内存里筛选，避免每次翻页打好几个请求。
// 在进程内做 20 秒的短缓存（原零依赖版本的做法），大幅减少重复请求 Supabase。
const BILLS_TTL = 20_000;
let billsCache: { at: number; rows: Bill[] | null } = { at: 0, rows: null };

async function fetchBills(): Promise<Bill[]> {
  const now = Date.now();
  if (billsCache.rows && now - billsCache.at < BILLS_TTL) {
    return billsCache.rows;
  }
  const rows = await rest<Bill[]>("bills", BILL_SELECT);
  billsCache = { at: now, rows };
  return rows;
}

// 同一请求内去重（React cache），跨请求复用进程内短缓存
export const allBills = cache(fetchBills);

// 任何写入后立即失效，保证看到的是最新数据
export function invalidateBills(): void {
  billsCache = { at: 0, rows: null };
}

function nameMap(users: User[]): Map<number, string> {
  return new Map(users.map((user) => [user.id, user.display_name] as [number, string]));
}

function withNames(bill: Bill, names: Map<number, string>): Bill {
  return {
    ...bill,
    creator_name: names.get(bill.created_by_id) || "—",
    confirmer_name: bill.confirmed_by_id ? names.get(bill.confirmed_by_id) || "" : "",
  };
}

function statsOf(bills: Bill[]): Stats {
  return {
    totalCount: bills.length,
    totalCents: bills.reduce((sum, bill) => sum + bill.amount_cents, 0),
    pendingCount: bills.filter((bill) => bill.status === "PENDING").length,
    confirmedCount: bills.filter((bill) => bill.status === "CONFIRMED").length,
  };
}

export async function listBills(uid: number, filters: BillFilters): Promise<BillsPageData> {
  const [bills, users] = await Promise.all([allBills(), listUsers()]);
  const kw = filters.keyword.replace(/[,%()*]/g, " ").trim().toLowerCase();
  const matched = bills.filter((bill) => {
    if (filters.status && bill.status !== filters.status) return false;
    if (filters.period && bill.period !== filters.period) return false;
    if (kw) {
      const hay = `${bill.bill_no} ${bill.category} ${bill.remark || ""}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  // 最近创建的排在最前
  const ordered = [...matched].sort(
    (a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")) || b.id - a.id,
  );

  const names = nameMap(users);
  return {
    myBills: ordered
      .filter((bill) => bill.created_by_id === uid)
      .map((bill) => withNames(bill, names)),
    otherBills: ordered
      .filter((bill) => bill.created_by_id !== uid)
      .map((bill) => withNames(bill, names)),
    familyBills: ordered.map((bill) => withNames(bill, names)),
    otherUser: users.find((user) => user.id !== uid) || null,
    myStats: statsOf(bills.filter((bill) => bill.created_by_id === uid)),
    otherStats: statsOf(bills.filter((bill) => bill.created_by_id !== uid)),
    familyStats: statsOf(bills),
    periods: [...new Set(bills.map((bill) => bill.period))].sort().reverse(),
  };
}

export async function getBill(id: number): Promise<Bill> {
  const [bills, users] = await Promise.all([allBills(), listUsers()]);
  const bill = bills.find((row) => row.id === id);
  if (!bill) throw new ServiceError("开销记录不存在", 404);
  return withNames(bill, nameMap(users));
}

export type BillInput = {
  period: string;
  category: string;
  remark: string | null;
  amountCents: number;
};

export function readBillForm(input: Record<string, unknown>): BillInput {
  const period = String(input.period ?? "").trim();
  const category = String(input.category ?? "").trim();
  const remark = String(input.remark ?? "").trim();
  if (!isValidPeriod(period)) {
    throw new ServiceError("月份格式不正确，应为 YYYY-MM，例如 2026-12");
  }
  if (!category) throw new ServiceError("请选择开销类别");
  if (remark.length > 500) throw new ServiceError("备注不能超过 500 字");
  const amountCents = yuanToCents(input.amount);
  if (amountCents === null) {
    throw new ServiceError("金额必须为大于 0 的数字，最多保留两位小数");
  }
  return { period, category, remark: remark || null, amountCents };
}

// 编号按月独立递增：当月没有记录时从 0001 开始
export async function nextBillNo(period: string): Promise<string> {
  const rows = (await allBills()).filter((bill) => bill.period === period);
  let max = 0;
  for (const row of rows) {
    const match = /-(\d+)$/.exec(String(row.bill_no || ""));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `K${period.replace("-", "")}-${String(max + 1).padStart(4, "0")}`;
}

export async function createBill(uid: number, input: Record<string, unknown>): Promise<Bill> {
  const { period, category, remark, amountCents } = readBillForm(input);
  const now = new Date().toISOString();
  const billNo = await nextBillNo(period);
  const rows = await rest<Bill[]>("bills", "", {
    method: "POST",
    prefer: "return=representation",
    body: {
      bill_no: billNo,
      period,
      category,
      amount_cents: amountCents,
      remark,
      status: "PENDING",
      submitted_at: now,
      created_by_id: uid,
    },
  });
  invalidateBills();
  return rows[0];
}

export async function updateBill(
  id: number,
  uid: number,
  input: Record<string, unknown>,
): Promise<void> {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) {
    throw new ServiceError("只能编辑自己创建的开销记录", 403);
  }
  if (bill.status !== "PENDING") {
    throw new ServiceError("该记录已被确认，不能再编辑");
  }
  const { period, category, remark, amountCents } = readBillForm(input);
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: {
      period,
      category,
      amount_cents: amountCents,
      remark,
      updated_at: new Date().toISOString(),
    },
  });
  invalidateBills();
}

export async function deleteBill(id: number, uid: number): Promise<void> {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) {
    throw new ServiceError("只能删除自己创建的开销记录", 403);
  }
  if (bill.status !== "PENDING") {
    throw new ServiceError("该记录已被确认，不能删除");
  }
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "DELETE",
    prefer: "return=minimal",
  });
  invalidateBills();
}

// 对方点开详情即算浏览：只记录第一次浏览，重复打开不再写库
export async function markViewed(bill: Bill, uid: number): Promise<Bill> {
  if (bill.created_by_id === uid || bill.viewed_at) return bill;
  const now = new Date().toISOString();
  try {
    await rest("bills", q([["id", `eq.${bill.id}`], ["viewed_at", "is.null"]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { viewed_by_id: uid, viewed_at: now },
    });
  } catch (error) {
    console.error("标记已浏览失败：", (error as Error).message);
    return bill;
  }
  invalidateBills();
  return { ...bill, viewed_by_id: uid, viewed_at: now };
}

// 打开「对方的开销」列表时，把对方还没被看过的记录一次性标记为已浏览
export async function markAllViewed(uid: number): Promise<void> {
  const pending = (await allBills()).filter(
    (bill) => bill.created_by_id !== uid && !bill.viewed_at,
  );
  if (!pending.length) return;
  try {
    await rest("bills", q([["created_by_id", `neq.${uid}`], ["viewed_at", "is.null"]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { viewed_by_id: uid, viewed_at: new Date().toISOString() },
    });
  } catch (error) {
    console.error("批量标记已浏览失败：", (error as Error).message);
    return;
  }
  invalidateBills();
}

export async function confirmBill(id: number, uid: number): Promise<void> {
  const bill = await getBill(id);
  if (bill.created_by_id === uid) {
    throw new ServiceError("不能确认自己的记录，需要由对方用户确认", 403);
  }
  if (bill.status !== "PENDING") {
    throw new ServiceError("该记录已确认，无需重复确认");
  }
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { status: "CONFIRMED", confirmed_by_id: uid, confirmed_at: new Date().toISOString() },
  });
  invalidateBills();
}
