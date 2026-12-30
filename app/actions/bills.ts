"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import {
  confirmBill,
  createBill,
  deleteBill,
  updateBill,
} from "@/lib/bills";
import { ServiceError } from "@/lib/errors";
import type { Bill, BillFormState } from "@/lib/types";

const flashUrl = (path: string, message: string, type: "ok" | "error" = "ok") => {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("flash", message);
  params.set("ft", type);
  return `${base}?${params.toString()}`;
};

export async function createBillAction(
  _prev: BillFormState,
  formData: FormData,
): Promise<BillFormState> {
  const user = await requireUser();
  const payload = Object.fromEntries(formData.entries());

  let bill: Bill;
  try {
    bill = await createBill(user.id, payload);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  redirect(flashUrl("/bills", `已保存 ${bill.bill_no}，等待对方确认`));
}

export async function updateBillAction(
  _prev: BillFormState,
  formData: FormData,
): Promise<BillFormState> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  const payload = Object.fromEntries(formData.entries());

  try {
    await updateBill(id, user.id, payload);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  redirect(flashUrl("/bills", "记录已更新"));
}

export async function deleteBillAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(formData.get("id"));

  let message = "记录已删除";
  let type: "ok" | "error" = "ok";
  try {
    await deleteBill(id, user.id);
  } catch (error) {
    if (error instanceof ServiceError) {
      message = error.message;
      type = "error";
    } else {
      throw error;
    }
  }
  redirect(flashUrl("/bills", message, type));
}

export async function confirmBillAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(formData.get("id"));

  let message = "已确认";
  let type: "ok" | "error" = "ok";
  try {
    await confirmBill(id, user.id);
  } catch (error) {
    if (error instanceof ServiceError) {
      message = error.message;
      type = "error";
    } else {
      throw error;
    }
  }
  redirect(flashUrl("/bills?tab=others", message, type));
}
