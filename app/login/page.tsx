import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthLayout } from "@/components/auth-layout";
import { LoginForm } from "@/components/auth-forms";
import { FlashBanner } from "@/components/flash-banner";
import { getCurrentUser } from "@/lib/auth";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getCurrentUser()) redirect("/bills");

  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  return (
    <AuthLayout title="孩子开销账本" subtitle="家庭记账 · 一方记录，对方确认">
      <FlashBanner message={flash} type={ft} />
      <LoginForm />
      <p className="mt-5 text-center text-sm text-muted-foreground">
        还没有账号？
        <Link href="/register" className="font-medium text-primary hover:underline">
          立即注册
        </Link>
      </p>
    </AuthLayout>
  );
}
