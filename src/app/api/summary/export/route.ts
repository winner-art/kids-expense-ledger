import { csvResponse, jsonError, requireApiUser } from "@/lib/api";
import {
  buildCategoryCsv,
  buildMonthlyDetailCsv,
  getMonthlySummary,
} from "@/lib/bill-service";
import { isValidPeriod } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") || "";
  if (!isValidPeriod(month)) {
    return jsonError("请提供正确的月份参数 month，格式 YYYY-MM");
  }
  const scope = searchParams.get("scope") === "all" ? "all" : "mine";
  const group = searchParams.get("group") === "detail" ? "detail" : "category";
  const ownerFilter = scope === "mine" ? { createdById: auth.user.id } : {};

  if (group === "detail") {
    const bills = await prisma.bill.findMany({
      where: { period: month, ...ownerFilter },
      include: { createdBy: { select: { displayName: true, username: true } } },
      orderBy: { billNo: "asc" },
    });
    return csvResponse(buildMonthlyDetailCsv(bills), `孩子开销明细_${month}.csv`);
  }

  const summary = await getMonthlySummary(month, scope, auth.user.id);
  return csvResponse(
    buildCategoryCsv(summary),
    `孩子开销汇总_${month}_按类别.csv`
  );
}
