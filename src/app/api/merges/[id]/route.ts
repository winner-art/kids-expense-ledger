import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { id } = await context.params;
  const mergeId = Number(id);
  if (!Number.isInteger(mergeId) || mergeId <= 0) return jsonError("无效的合并单 ID");

  const merge = await prisma.billMerge.findUnique({
    where: { id: mergeId },
    include: {
      bills: { orderBy: { billNo: "asc" } },
      createdBy: { select: { displayName: true, username: true } },
    },
  });
  if (!merge) return jsonError("合并单不存在", 404);

  return NextResponse.json({
    merge,
    isOwner: merge.createdById === auth.user.id,
  });
}
