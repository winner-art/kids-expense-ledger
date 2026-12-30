import Link from "next/link";

import { PasswordForm } from "@/components/auth-forms";
import { FlashBanner } from "@/components/flash-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function PasswordPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const flash = typeof searchParams.flash === "string" ? searchParams.flash : undefined;
  const ft = typeof searchParams.ft === "string" ? searchParams.ft : undefined;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="修改密码">
        <Button asChild variant="outline" size="sm">
          <Link href="/bills">返回列表</Link>
        </Button>
      </PageHeader>
      <FlashBanner message={flash} type={ft} />
      <div className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
        <PasswordForm />
      </div>
    </div>
  );
}
