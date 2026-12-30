import type { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { categoryCsv, monthlyDetailCsv } from "@/lib/csv";
import { currentMonth } from "@/lib/date";
import { getSummary, parseScope } from "@/lib/summary";
import type { SummaryMode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("未登录", { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const scope = parseScope(sp.get("scope"));
  const mode: SummaryMode = sp.get("mode") === "year" ? "year" : "month";
  const value =
    sp.get("value") ||
    sp.get("month") ||
    (mode === "year" ? currentMonth().slice(0, 4) : currentMonth());

  const summary = await getSummary(mode, value, scope, user.id);
  const detail = sp.get("group") === "detail";
  const csv = detail ? monthlyDetailCsv(summary.bills) : categoryCsv(summary);
  const filename = detail
    ? `bills-${value}-${scope}.csv`
    : `summary-${value}-${scope}.csv`;

  return new Response("\ufeff" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
