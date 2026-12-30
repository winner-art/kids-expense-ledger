import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">404</h1>
      <p className="text-sm text-muted-foreground">页面不存在</p>
      <Button asChild>
        <Link href="/bills">回到开销记录</Link>
      </Button>
    </div>
  );
}
