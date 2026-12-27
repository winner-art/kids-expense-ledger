import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { submitAllDrafts } from "@/lib/bill-service";
import { isValidPeriod } from "@/lib/format";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  let period: string | undefined;
  try {
    const body = await request.json();
    if (body?.period) period = String(body.period);
  } catch {
    // 允许空请求体，表示提交全部草稿
  }
  if (period && !isValidPeriod(period)) return jsonError("月份格式不正确");

  const count = await submitAllDrafts(auth.user.id, period);
  return NextResponse.json({
    count,
    message: count > 0 ? `已自动提交 ${count} 条草稿开销记录` : "没有待提交的草稿开销记录",
  });
}
