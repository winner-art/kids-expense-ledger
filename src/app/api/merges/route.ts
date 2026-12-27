import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { createMerges, ServiceError } from "@/lib/bill-service";
import { isValidPeriod } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { searchParams } = new URL(request.url);
  const period = searchParams.get("period") || "";
  const keyword = (searchParams.get("keyword") || "").trim();

  const baseWhere = {
    ...(period ? { period } : {}),
    ...(keyword ? { mergeNo: { contains: keyword } } : {}),
  };
  const include = {
    createdBy: { select: { id: true, username: true, displayName: true } },
    bills: {
      select: {
        id: true,
        billNo: true,
        category: true,
        amountCents: true,
        submittedAt: true,
      },
      orderBy: { billNo: "asc" as const },
    },
  };

  const [myMerges, otherMerges, myPendingCount, otherPendingCount, allMerges, periods] =
    await Promise.all([
      prisma.billMerge.findMany({
        where: { ...baseWhere, createdById: auth.user.id },
        include,
        orderBy: [{ period: "desc" }, { mergeNo: "desc" }],
      }),
      prisma.billMerge.findMany({
        where: { ...baseWhere, createdById: { not: auth.user.id } },
        include,
        orderBy: [{ period: "desc" }, { mergeNo: "desc" }],
      }),
      prisma.bill.count({
        where: { createdById: auth.user.id, status: "SUBMITTED" },
      }),
      prisma.bill.count({
        where: { createdById: { not: auth.user.id }, status: "SUBMITTED" },
      }),
      prisma.billMerge.findMany({ select: { period: true }, distinct: ["period"] }),
      prisma.billMerge.findMany({
        where: { ...baseWhere },
        select: { period: true },
        distinct: ["period"],
      }),
    ]);

  return NextResponse.json({
    myMerges,
    otherMerges,
    myPendingCount,
    otherPendingCount,
    periods: periods.map((p) => p.period).sort().reverse(),
    myTotalCents: myMerges.reduce((s, m) => s + m.totalCents, 0),
    otherTotalCents: otherMerges.reduce((s, m) => s + m.totalCents, 0),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  let body: { period?: string } = {};
  try {
    body = await request.json();
  } catch {
    // 允许无请求体：合并全部已提交的开销记录
  }
  if (body.period && !isValidPeriod(body.period)) {
    return jsonError("月份格式不正确，应为 YYYY-MM");
  }

  try {
    const result = await createMerges(auth.user.id, {
      period: body.period || undefined,
    });
    return NextResponse.json({
      ...result,
      message:
        result.created.length > 0
          ? `已生成 ${result.created.length} 张月度合并单，合并 ${result.mergedBillCount} 条开销记录${
              result.skipped.length > 0 ? `，跳过 ${result.skipped.length} 个已合并分组` : ""
            }`
          : "没有新的合并单可生成（相关分组均已合并，未重复合并）",
    });
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    console.error("生成合并单失败：", error);
    return jsonError("生成合并单失败，请稍后重试", 500);
  }
}
