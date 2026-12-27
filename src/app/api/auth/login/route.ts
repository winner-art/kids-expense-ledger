import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, sessionCookieOptions, verifyPassword } from "@/lib/auth";
import { COOKIE_NAME } from "@/lib/constants";
import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const loginSchema = z.object({
  username: z.string().trim().min(1, "请输入用户名"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("请求格式错误");
  }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0].message);
  }

  const user = await prisma.user.findUnique({
    where: { username: parsed.data.username },
  });
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return jsonError("用户名或密码错误", 401);
  }

  const response = NextResponse.json({
    user: { id: user.id, username: user.username, displayName: user.displayName },
  });
  response.cookies.set(COOKIE_NAME, createSessionToken(user.id), sessionCookieOptions);
  return response;
}
