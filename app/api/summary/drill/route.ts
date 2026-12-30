import type { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { getSummary, groupByMember, parseScope } from "@/lib/summary";

export const dynamic = "force-dynamic";

// 汇总下钻的懒加载接口：展开月份 → 成员；展开成员 → 该月账目
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const level = sp.get("level") === "bills" ? "bills" : "members";
  const value = sp.get("value") || "";
  const scope = parseScope(sp.get("scope"));

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    return Response.json(
      level === "bills" ? { kind: "bills", bills: [] } : { kind: "members", nodes: [] },
    );
  }

  const summary = await getSummary("month", value, scope, user.id);

  if (level === "bills") {
    const uid = Number(sp.get("uid"));
    const bills = summary.bills
      .filter((bill) => bill.created_by_id === uid)
      .map((bill) => ({
        id: bill.id,
        bill_no: bill.bill_no,
        period: bill.period,
        category: bill.category,
        amount_cents: bill.amount_cents,
        status: bill.status,
        remark: bill.remark,
      }));
    return Response.json({ kind: "bills", bills });
  }

  const nodes = groupByMember(summary.bills).map((member) => ({
    key: `u-${member.id}`,
    label: member.name,
    count: member.count,
    totalCents: member.totalCents,
    url: `/api/summary/drill?level=bills&value=${value}&scope=${scope}&uid=${member.id}`,
  }));

  return Response.json({ kind: "members", nodes });
}
