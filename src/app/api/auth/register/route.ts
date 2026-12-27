import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, hashPassword, sessionCookieOptions } from "@/lib/auth";
import { COOKIE_NAME } from "@/lib/constants";
import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, "用户名至少 2 个字符")
    .max(32, "用户名最多 32 个字符")
    .regex(
      /^[\w\u4e00-\u9fa5.-]+$/,
      "用户名仅支持字母、数字、下划线、点、横线或中文"
    ),
  password: z.string().min(6, "密码至少 6 位").max(72, "密码最多 72 位"),
  displayName: z.string().trim().max(32, "显示名称最多 32 个字符").optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("请求格式错误");
  }
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0].message);
  }

  const { username, password, displayName } = parsed.data;
  const exists = await prisma.user.findUnique({ where: { username } });
  if (exists) return jsonError("该用户名已被注册，请换一个", 409);

  const user = await prisma.user.create({
    data: {
      username,
      passwordHash: hashPassword(password),
      displayName: displayName || username,
    },
    select: { id: true, username: true, displayName: true },
  });

  const response = NextResponse.json({ user }, { status: 201 });
  response.cookies.set(COOKIE_NAME, createSessionToken(user.id), sessionCookieOptions);
  return response;
}
