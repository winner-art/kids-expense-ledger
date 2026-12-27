"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/client";

export function RegisterForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    setLoading(true);
    try {
      await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ username, password, displayName }),
      });
      router.push("/bills");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "注册失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 to-brand-50 p-4">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-7 text-center">
          <Image
            src="/logo.svg"
            alt="孩子开销账本"
            width={232}
            height={48}
            className="mx-auto h-10 w-auto"
            priority
          />
          <h1 className="mt-4 text-xl font-bold text-slate-900">注册账号</h1>
          <p className="mt-1 text-sm text-slate-500">创建家庭成员账号，注册后自动登录</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="username">
              用户名 <span className="text-rose-500">*</span>
            </label>
            <input
              id="username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="2-32 位，字母/数字/下划线/中文"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="displayName">
              显示名称（选填）
            </label>
            <input
              id="displayName"
              className="input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="不填则默认使用用户名"
              maxLength={32}
            />
          </div>
          <div>
            <label className="label" htmlFor="password">
              密码 <span className="text-rose-500">*</span>
            </label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 6 位"
              autoComplete="new-password"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="confirmPassword">
              确认密码 <span className="text-rose-500">*</span>
            </label>
            <input
              id="confirmPassword"
              type="password"
              className="input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入密码"
              autoComplete="new-password"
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
            {loading ? "注册中..." : "注册并登录"}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-slate-500">
          已有账号？
          <Link href="/login" className="ml-1 font-medium text-brand-600 hover:underline">
            返回登录
          </Link>
        </div>
      </div>
    </div>
  );
}
