"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PieChart, PlusCircle, Receipt, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/actions/auth";

const NAV = [
  { href: "/bills", label: "开销记录", icon: Receipt },
  { href: "/bills/new", label: "记一笔", icon: PlusCircle },
  { href: "/summary", label: "汇总", icon: PieChart },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/bills") {
    return pathname === "/bills" || /^\/bills\/\d+/.test(pathname);
  }
  if (href === "/bills/new") return pathname === "/bills/new";
  if (href === "/summary") return pathname.startsWith("/summary");
  return false;
}

export function AppShell({
  displayName,
  children,
}: {
  displayName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="relative isolate min-h-dvh overflow-x-hidden">
      {/* 装饰性光斑背景 */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-24 right-[-6rem] h-72 w-72 rounded-full bg-[hsl(160_75%_45%)]/25 blur-3xl animate-float" />
        <div className="absolute top-1/3 left-[-6rem] h-80 w-80 rounded-full bg-[hsl(188_85%_55%)]/20 blur-3xl" />
        <div className="absolute bottom-[-6rem] left-1/3 h-72 w-72 rounded-full bg-[hsl(150_80%_55%)]/15 blur-3xl" />
      </div>

      <header className="sticky top-0 z-30 border-b border-white/60 bg-white/70 backdrop-blur-xl top-glow safe-top">
        <div className="container flex h-14 items-center gap-3">
          <Link href="/bills" className="flex items-center gap-2 font-semibold">
            <span className="brand-gradient grid h-8 w-8 place-items-center rounded-xl text-white shadow-md shadow-primary/30">
              <Wallet className="h-4 w-4" />
            </span>
            <span className="text-[15px] font-bold tracking-tight sm:text-base">
              孩子开销账本
            </span>
          </Link>

          <nav className="ml-2 hidden items-center gap-1 md:flex">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-all duration-200",
                    active
                      ? "brand-gradient font-medium text-white shadow-md shadow-primary/25"
                      : "text-muted-foreground hover:bg-white/70 hover:text-foreground",
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5 text-sm">
            <span className="hidden max-w-[8rem] truncate rounded-full bg-white/70 px-3 py-1 text-muted-foreground sm:inline">
              {displayName}
            </span>
            <Button asChild variant="ghost" size="sm" className="rounded-full text-muted-foreground">
              <Link href="/password">改密码</Link>
            </Button>
            <form action={logoutAction}>
              <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground">
                退出
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="container animate-fade-up py-6 pb-28 md:pb-12">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 bg-white/85 backdrop-blur-xl safe-bottom md:hidden">
        <div className="flex">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] transition-colors",
                  active ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                {active ? (
                  <span className="brand-gradient absolute top-1 h-1 w-8 rounded-full" />
                ) : null}
                <item.icon
                  className={cn(
                    "h-5 w-5",
                    active && "drop-shadow-[0_3px_8px_hsl(160_72%_30%/0.45)]",
                  )}
                />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
