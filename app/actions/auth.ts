"use server";

import { redirect } from "next/navigation";

import {
  clearSessionCookie,
  hashPassword,
  requireUser,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { MAX_USERS } from "@/lib/constants";
import { q, rest } from "@/lib/supabase";
import type { AuthState, User } from "@/lib/types";
import { listUsers, invalidateUsers } from "@/lib/users";

const flashUrl = (path: string, message: string, type: "ok" | "error" = "ok") =>
  `${path}?flash=${encodeURIComponent(message)}&ft=${type}`;

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");

  const rows = await rest<(User & { password_hash: string })[]>(
    "users",
    q([
      ["select", "*"],
      ["username", `eq.${username}`],
    ]),
  );

  if (rows.length && verifyPassword(password, rows[0].password_hash)) {
    setSessionCookie(rows[0].id);
    redirect(flashUrl("/bills", "登录成功"));
  }
  return { error: "用户名或密码不正确" };
}

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const initial = await listUsers();
  if (initial.length >= MAX_USERS) {
    return { error: "注册已关闭：家庭成员名额已满" };
  }

  const username = String(formData.get("username") || "").trim();
  const displayName = String(formData.get("display_name") || "").trim();
  const password = String(formData.get("password") || "");

  if (username.length < 3 || username.length > 20) {
    return { error: "用户名长度需为 3-20 个字符" };
  }
  if (!displayName) return { error: "请填写显示名称" };
  if (password.length < 6) return { error: "密码至少 6 位" };

  const existing = await rest<{ id: number }[]>(
    "users",
    q([
      ["select", "id"],
      ["username", `eq.${username}`],
    ]),
  );
  if (existing.length) return { error: "该用户名已被使用" };

  // 插入前再确认一次名额，避免并发注册超过上限（直接查库，绕过请求级缓存）
  const latest = await rest<{ id: number }[]>("users", q([["select", "id"]]));
  if (latest.length >= MAX_USERS) {
    return { error: "注册已关闭：家庭成员名额已满" };
  }

  const rows = await rest<User[]>("users", "", {
    method: "POST",
    prefer: "return=representation",
    body: {
      username,
      display_name: displayName,
      password_hash: hashPassword(password),
    },
  });
  setSessionCookie(rows[0].id);
  invalidateUsers();
  redirect(flashUrl("/bills", "注册成功，已为你登录"));
}

export async function logoutAction(): Promise<void> {
  clearSessionCookie();
  redirect("/login");
}

export async function changePasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const user = await requireUser();
  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  const confirm = String(formData.get("confirm") || "");

  const rows = await rest<{ password_hash: string }[]>(
    "users",
    q([
      ["select", "password_hash"],
      ["id", `eq.${user.id}`],
    ]),
  );

  if (!rows.length || !verifyPassword(current, rows[0].password_hash)) {
    return { error: "当前密码不正确" };
  }
  if (next.length < 6) return { error: "新密码至少 6 位" };
  if (next !== confirm) return { error: "两次输入的新密码不一致" };
  if (next === current) return { error: "新密码不能与当前密码相同" };

  await rest("users", q([["id", `eq.${user.id}`]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { password_hash: hashPassword(next) },
  });

  redirect(flashUrl("/password", "密码已修改，下次登录请用新密码"));
}
