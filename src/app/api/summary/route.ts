import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { getMonthlySummary } from "@/lib/bill-service";
import { isValidPeriod } from "@/lib/format";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") || "";
  if (!isValidPeriod(month)) {
    return jsonError("请提供正确的月份参数 month，格式 YYYY-MM");
  }

  const scope = searchParams.get("scope") === "all" ? "all" : "mine";
  return NextResponse.json({
    summary: await getMonthlySummary(month, scope, auth.user.id),
  });
}
