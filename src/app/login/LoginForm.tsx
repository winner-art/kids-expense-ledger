"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/client";

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("123456");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      router.push("/bills");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 to-brand-50 p-4">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-8 text-center">
          <Image
            src="/logo.svg"
            alt="孩子开销账本"
            width={232}
            height={48}
            className="mx-auto h-12 w-auto"
            priority
          />
          <p className="mt-3 text-sm text-slate-500">登录后记录与统计日常育儿开销</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="username">
              用户名
            </label>
            <input
              id="username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入用户名"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              密码
            </label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-2.5"
          >
            {loading ? "登录中..." : "登录"}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-slate-500">
          还没有账号？
          <Link href="/register" className="ml-1 font-medium text-brand-600 hover:underline">
            立即注册
          </Link>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
          示例账号：<span className="font-mono text-slate-700">admin</span>（林妈妈）／
          <span className="font-mono text-slate-700">li</span>（陈爸爸），密码均为
          <span className="font-mono text-slate-700">123456</span>
        </div>
      </div>
    </div>
  );
}
