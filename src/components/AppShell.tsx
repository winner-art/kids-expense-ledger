"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { SessionUser } from "@/lib/auth";

const NAV_ITEMS = [
  { href: "/bills", label: "开销记录", icon: "📋" },
  { href: "/bills/new", label: "记一笔", icon: "➕" },
  { href: "/merges", label: "月度合并单", icon: "🧾" },
  { href: "/summary", label: "月度汇总", icon: "📊" },
];

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function isActive(href: string) {
    if (href === "/bills") return pathname === "/bills";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-screen lg:flex">
      {/* 侧边栏（桌面） */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-100 px-4">
          <Link href="/bills" className="block" aria-label="孩子开销账本首页">
            <Image
              src="/logo.svg"
              alt="孩子开销账本"
              width={232}
              height={48}
              className="h-10 w-auto"
              priority
            />
          </Link>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive(item.href)
                  ? "bg-brand-50 text-brand-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <span className="text-base leading-none">{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-slate-800">
                {user.displayName}
              </div>
              <div className="truncate text-xs text-slate-400">@{user.username}</div>
            </div>
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-rose-600"
            >
              退出
            </button>
          </div>
        </div>
      </aside>

      {/* 主内容 */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <Link href="/bills" className="block" aria-label="孩子开销账本首页">
            <Image
              src="/logo.svg"
              alt="孩子开销账本"
              width={232}
              height={48}
              className="h-7 w-auto"
              priority
            />
          </Link>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="text-xs text-slate-500 hover:text-rose-600"
          >
            退出登录
          </button>
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                isActive(item.href)
                  ? "bg-brand-50 text-brand-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {item.icon} {item.label}
            </Link>
          ))}
        </nav>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
