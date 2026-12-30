import Link from "next/link";
import { redirect } from "next/navigation";
import { UserX } from "lucide-react";

import { AuthLayout } from "@/components/auth-layout";
import { RegisterForm } from "@/components/auth-forms";
import { FlashBanner } from "@/components/flash-banner";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getCurrentUser } from "@/lib/auth";
import { MAX_USERS } from "@/lib/constants";
import { listUsers } from "@/lib/users";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getCurrentUser()) redirect("/bills");

  const users = await listUsers();
  const closed = users.length >= MAX_USERS;
  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  if (closed) {
    return (
      <AuthLayout title="注册已关闭">
        <div className="space-y-4">
          <Alert variant="warning">
            <UserX className="h-4 w-4" />
            <AlertDescription>
              本系统仅供 {MAX_USERS} 位家庭成员使用，当前已有 {users.length} 位成员。
            </AlertDescription>
          </Alert>
          <p className="text-sm text-muted-foreground">
            两位成员互为对方用户，可查看并确认对方记录。请使用已有账号登录。
          </p>
          <Button asChild className="w-full">
            <Link href="/login">去登录</Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="注册家庭成员" subtitle={`仅限 ${MAX_USERS} 位家庭成员`}>
      <FlashBanner message={flash} type={ft} />
      <RegisterForm />
      <p className="mt-5 text-center text-sm text-muted-foreground">
        已有账号？
        <Link href="/login" className="font-medium text-primary hover:underline">
          去登录
        </Link>
      </p>
    </AuthLayout>
  );
}
