import { csvResponse, jsonError, requireApiUser } from "@/lib/api";
import { buildMergeDetailCsv } from "@/lib/bill-service";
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
    include: { bills: { orderBy: { billNo: "asc" } } },
  });
  if (!merge) return jsonError("合并单不存在", 404);

  return csvResponse(
    buildMergeDetailCsv(merge),
    `合并单明细_${merge.mergeNo}.csv`
  );
}
