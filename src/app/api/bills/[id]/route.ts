import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { prisma } from "@/lib/prisma";

/** 任意登录用户可查看任意开销记录详情（只读） */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { id } = await context.params;
  const billId = Number(id);
  if (!Number.isInteger(billId) || billId <= 0) return jsonError("无效的开销记录 ID");

  const bill = await prisma.bill.findUnique({
    where: { id: billId },
    include: {
      createdBy: { select: { id: true, username: true, displayName: true } },
      merge: {
        select: {
          id: true,
          mergeNo: true,
          period: true,
          totalCents: true,
        },
      },
    },
  });
  if (!bill) return jsonError("开销记录不存在", 404);

  return NextResponse.json({ bill, isOwner: bill.createdById === auth.user.id });
}

/** 仅开销记录创建人可删除，且仅限草稿 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { id } = await context.params;
  const billId = Number(id);
  if (!Number.isInteger(billId) || billId <= 0) return jsonError("无效的开销记录 ID");

  const bill = await prisma.bill.findUnique({ where: { id: billId } });
  if (!bill) return jsonError("开销记录不存在", 404);
  if (bill.createdById !== auth.user.id) {
    return jsonError("只能删除自己创建的开销记录", 403);
  }
  if (bill.status !== "DRAFT") return jsonError("仅草稿开销记录可以删除");

  await prisma.bill.delete({ where: { id: billId } });
  return NextResponse.json({ ok: true, message: "草稿开销记录已删除" });
}
