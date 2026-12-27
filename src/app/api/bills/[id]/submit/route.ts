import { NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { ServiceError, submitBill } from "@/lib/bill-service";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  const { id } = await context.params;
  const billId = Number(id);
  if (!Number.isInteger(billId) || billId <= 0) return jsonError("无效的开销记录 ID");

  try {
    const bill = await submitBill(billId, auth.user.id);
    return NextResponse.json({ bill, message: "开销记录已提交" });
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    console.error("提交开销记录失败：", error);
    return jsonError("提交开销记录失败", 500);
  }
}
