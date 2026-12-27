import { randomUUID } from "crypto";
import type { Bill, BillMerge } from "@prisma/client";
import { prisma } from "./prisma";
import { formatMoney, isValidPeriod, yuanToCents, csvCell } from "./format";

export type CreateBillInput = {
  period: string;
  category: string;
  amount: string | number;
  remark?: string;
  submitNow?: boolean;
};

export async function createBill(input: CreateBillInput, userId: number): Promise<Bill> {
  if (!isValidPeriod(input.period)) {
    throw new ServiceError("月份格式不正确，应为 YYYY-MM，例如 2026-12");
  }
  const category = input.category?.trim();
  if (!category) throw new ServiceError("请选择开销类别");
  if (category.length > 50) throw new ServiceError("开销类别过长");
  const amountCents = yuanToCents(input.amount);
  if (amountCents === null) {
    throw new ServiceError("金额必须为大于 0 的数字，最多保留两位小数");
  }
  const remark = (input.remark || "").trim();
  if (remark.length > 500) throw new ServiceError("备注不能超过 500 字");

  const submitNow = Boolean(input.submitNow);
  const prefix = `K${input.period.replace("-", "")}-`;

  return prisma.$transaction(async (tx) => {
    const created = await tx.bill.create({
      data: {
        billNo: `TMP-${randomUUID()}`,
        period: input.period,
        category,
        amountCents,
        remark: remark || null,
        status: submitNow ? "SUBMITTED" : "DRAFT",
        submittedAt: submitNow ? new Date() : null,
        createdById: userId,
      },
    });
    return tx.bill.update({
      where: { id: created.id },
      data: { billNo: `${prefix}${String(created.id).padStart(4, "0")}` },
    });
  });
}

export async function submitBill(billId: number, userId: number): Promise<Bill> {
  const bill = await prisma.bill.findUnique({ where: { id: billId } });
  if (!bill) throw new ServiceError("开销记录不存在", 404);
  if (bill.createdById !== userId) {
    throw new ServiceError("只能提交自己创建的开销记录", 403);
  }
  if (bill.status !== "DRAFT") {
    throw new ServiceError(
      bill.status === "SUBMITTED" ? "该记录已提交，无需重复提交" : "该记录已合并，无法再次提交"
    );
  }
  return prisma.bill.update({
    where: { id: billId },
    data: { status: "SUBMITTED", submittedAt: new Date() },
  });
}

export async function submitAllDrafts(
  userId: number,
  period?: string
): Promise<number> {
  const result = await prisma.bill.updateMany({
    where: {
      createdById: userId,
      status: "DRAFT",
      ...(period ? { period } : {}),
    },
    data: { status: "SUBMITTED", submittedAt: new Date() },
  });
  return result.count;
}

export type MergeResult = {
  created: Array<{
    mergeNo: string;
    period: string;
    billCount: number;
    totalCents: number;
  }>;
  skipped: Array<{ period: string; billCount: number; reason: string }>;
  mergedBillCount: number;
};

/**
 * 按「用户 + 月份」把当前用户已提交的开销记录生成月度合并单（每人每月一张）。
 * 数据库层 @@unique([createdById, period]) + 本函数前置检查，确保不会重复合并。
 */
export async function createMerges(
  userId: number,
  options?: { period?: string }
): Promise<MergeResult> {
  if (options?.period && !isValidPeriod(options.period)) {
    throw new ServiceError("月份格式不正确，应为 YYYY-MM");
  }

  return prisma.$transaction(async (tx) => {
    const submitted = await tx.bill.findMany({
      where: {
        createdById: userId,
        status: "SUBMITTED",
        ...(options?.period ? { period: options.period } : {}),
      },
      orderBy: [{ period: "asc" }, { billNo: "asc" }],
    });

    const groups = new Map<string, Bill[]>();
    for (const bill of submitted) {
      groups.set(bill.period, [...(groups.get(bill.period) || []), bill]);
    }

    const result: MergeResult = { created: [], skipped: [], mergedBillCount: 0 };

    for (const [period, group] of groups) {
      const existing = await tx.billMerge.findUnique({
        where: {
          createdById_period: { createdById: userId, period },
        },
      });
      if (existing) {
        result.skipped.push({
          period,
          billCount: group.length,
          reason: `该月已存在合并单 ${existing.mergeNo}，跳过以避免重复合并`,
        });
        continue;
      }

      const totalCents = group.reduce((sum, b) => sum + b.amountCents, 0);
      const placeholder = await tx.billMerge.create({
        data: {
          mergeNo: `TMP-${randomUUID()}`,
          period,
          totalCents,
          billCount: group.length,
          createdById: userId,
        },
      });
      const mergeNo = `M${period.replace("-", "")}-${String(placeholder.id).padStart(
        3,
        "0"
      )}`;
      const merge: BillMerge = await tx.billMerge.update({
        where: { id: placeholder.id },
        data: { mergeNo },
      });

      await tx.bill.updateMany({
        where: { id: { in: group.map((b) => b.id) }, status: "SUBMITTED" },
        data: { status: "MERGED", mergeId: merge.id },
      });

      result.created.push({
        mergeNo: merge.mergeNo,
        period,
        billCount: group.length,
        totalCents,
      });
      result.mergedBillCount += group.length;
    }

    if (result.created.length === 0 && result.skipped.length === 0) {
      throw new ServiceError("当前没有可合并的「已提交」记录，请先提交草稿记录");
    }

    return result;
  });
}

export type MonthlySummary = {
  month: string;
  availableMonths: string[];
  totalBills: number;
  totalCents: number;
  statusBreakdown: Record<
    "DRAFT" | "SUBMITTED" | "MERGED",
    { count: number; totalCents: number }
  >;
  mergeCount: number;
  mergeTotalCents: number;
  byCategory: Array<{
    category: string;
    billCount: number;
    totalCents: number;
  }>;
};

export async function getMonthlySummary(
  month: string,
  scope: "mine" | "all" = "mine",
  userId?: number
): Promise<MonthlySummary> {
  const ownerFilter =
    scope === "mine" && userId !== undefined ? { createdById: userId } : {};
  const [bills, merges, periods] = await Promise.all([
    prisma.bill.findMany({
      where: { period: month, ...ownerFilter },
      orderBy: { billNo: "asc" },
    }),
    prisma.billMerge.findMany({ where: { period: month, ...ownerFilter } }),
    prisma.bill.findMany({
      where: ownerFilter,
      select: { period: true },
      distinct: ["period"],
    }),
  ]);

  const statusBreakdown: MonthlySummary["statusBreakdown"] = {
    DRAFT: { count: 0, totalCents: 0 },
    SUBMITTED: { count: 0, totalCents: 0 },
    MERGED: { count: 0, totalCents: 0 },
  };
  const categoryMap = new Map<string, MonthlySummary["byCategory"][number]>();

  for (const bill of bills) {
    const key = bill.status as keyof MonthlySummary["statusBreakdown"];
    if (statusBreakdown[key]) {
      statusBreakdown[key].count += 1;
      statusBreakdown[key].totalCents += bill.amountCents;
    }

    let cat = categoryMap.get(bill.category);
    if (!cat) {
      cat = { category: bill.category, billCount: 0, totalCents: 0 };
      categoryMap.set(bill.category, cat);
    }
    cat.billCount += 1;
    cat.totalCents += bill.amountCents;
  }

  const byCategory = Array.from(categoryMap.values()).sort(
    (a, b) => b.totalCents - a.totalCents || a.category.localeCompare(b.category, "zh-CN")
  );
  const totalCents = bills.reduce((sum, b) => sum + b.amountCents, 0);

  return {
    month,
    availableMonths: periods.map((p) => p.period).sort().reverse(),
    totalBills: bills.length,
    totalCents,
    statusBreakdown,
    mergeCount: merges.length,
    mergeTotalCents: merges.reduce((sum, m) => sum + m.totalCents, 0),
    byCategory,
  };
}

/** 按月导出「按开销类别」汇总 CSV */
export function buildCategoryCsv(summary: MonthlySummary): string {
  const header = ["月份", "开销类别", "记录数", "金额(元)", "占总开销(%)"];
  const rows = summary.byCategory.map((row) =>
    [
      summary.month,
      row.category,
      row.billCount,
      (row.totalCents / 100).toFixed(2),
      summary.totalCents > 0
        ? ((row.totalCents / summary.totalCents) * 100).toFixed(1)
        : "0.0",
    ]
      .map(csvCell)
      .join(",")
  );
  const total = [
    summary.month,
    "合计",
    summary.totalBills,
    (summary.totalCents / 100).toFixed(2),
    "100.0",
  ]
    .map(csvCell)
    .join(",");
  return [header.map(csvCell).join(","), ...rows, total].join("\r\n");
}

/** 按月导出全部明细 CSV */
export function buildMonthlyDetailCsv(
  bills: Array<Bill & { createdBy: { displayName: string; username: string } }>
): string {
  const header = ["月份", "记录编号", "开销类别", "金额(元)", "状态", "备注", "提交时间", "记录人"];
  const statusLabel: Record<string, string> = {
    DRAFT: "草稿",
    SUBMITTED: "已提交",
    MERGED: "已合并",
  };
  const rows = bills.map((bill) =>
    [
      bill.period,
      bill.billNo,
      bill.category,
      (bill.amountCents / 100).toFixed(2),
      statusLabel[bill.status] || bill.status,
      bill.remark || "",
      bill.submittedAt
        ? bill.submittedAt.toISOString().slice(0, 16).replace("T", " ")
        : "",
      bill.createdBy.displayName,
    ]
      .map(csvCell)
      .join(",")
  );
  const totalCents = bills.reduce((sum, b) => sum + b.amountCents, 0);
  const total = ["合计", `共 ${bills.length} 笔`, "", (totalCents / 100).toFixed(2), "", "", "", ""]
    .map(csvCell)
    .join(",");
  return [header.map(csvCell).join(","), ...rows, total].join("\r\n");
}

export function buildMergeDetailCsv(
  merge: BillMerge & { bills: Bill[] }
): string {
  const header = ["合并单号", "记录编号", "月份", "开销类别", "金额(元)", "备注", "提交时间"];
  const rows = merge.bills.map((bill) =>
    [
      merge.mergeNo,
      bill.billNo,
      bill.period,
      bill.category,
      (bill.amountCents / 100).toFixed(2),
      bill.remark || "",
      bill.submittedAt ? bill.submittedAt.toISOString().slice(0, 16).replace("T", " ") : "",
    ]
      .map(csvCell)
      .join(",")
  );
  const total = [
    merge.mergeNo,
    "合计",
    merge.period,
    `共 ${merge.billCount} 笔`,
    (merge.totalCents / 100).toFixed(2),
    "",
    "",
  ]
    .map(csvCell)
    .join(",");
  return [header.map(csvCell).join(","), ...rows, total].join("\r\n");
}

export class ServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ServiceError";
    this.status = status;
  }
}
