import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { createBill, ServiceError } from "@/lib/bill-service";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "";
  const period = searchParams.get("period") || "";
  const keyword = (searchParams.get("keyword") || "").trim();

  const where = {
    ...(status && ["DRAFT", "SUBMITTED", "MERGED"].includes(status)
      ? { status }
      : {}),
    ...(period ? { period } : {}),
    ...(keyword
      ? {
          OR: [
            { billNo: { contains: keyword } },
            { category: { contains: keyword } },
            { remark: { contains: keyword } },
          ],
        }
      : {}),
  };

  const [myBills, otherBills, allBills, periods] = await Promise.all([
    prisma.bill.findMany({
      where: { ...where, createdById: auth.user.id },
      include: {
        createdBy: { select: { id: true, username: true, displayName: true } },
        merge: { select: { mergeNo: true } },
      },
      orderBy: [{ period: "desc" }, { billNo: "desc" }],
    }),
    prisma.bill.findMany({
      where: { ...where, createdById: { not: auth.user.id } },
      include: {
        createdBy: { select: { id: true, username: true, displayName: true } },
        merge: { select: { mergeNo: true } },
      },
      orderBy: [{ period: "desc" }, { billNo: "desc" }],
    }),
    prisma.bill.findMany({
      select: { status: true, amountCents: true, createdById: true },
    }),
    prisma.bill.findMany({ select: { period: true }, distinct: ["period"] }),
  ]);

  function buildStats(list: typeof allBills) {
    return {
      totalCount: list.length,
      totalCents: list.reduce((s, b) => s + b.amountCents, 0),
      draftCount: list.filter((b) => b.status === "DRAFT").length,
      submittedCount: list.filter((b) => b.status === "SUBMITTED").length,
      mergedCount: list.filter((b) => b.status === "MERGED").length,
    };
  }

  return NextResponse.json({
    myBills,
    otherBills,
    myStats: buildStats(allBills.filter((b) => b.createdById === auth.user.id)),
    otherStats: buildStats(allBills.filter((b) => b.createdById !== auth.user.id)),
    periods: periods.map((p) => p.period).sort().reverse(),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("请求格式错误");
  }

  try {
    const bill = await createBill(
      {
        period: String(body.period ?? ""),
        category: String(body.category ?? ""),
        amount: (body.amount as string | number) ?? "",
        remark: body.remark ? String(body.remark) : "",
        submitNow: Boolean(body.submitNow),
      },
      auth.user.id
    );
    return NextResponse.json({ bill }, { status: 201 });
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    console.error("保存开销记录失败：", error);
    return jsonError("保存开销记录失败，请稍后重试", 500);
  }
}
