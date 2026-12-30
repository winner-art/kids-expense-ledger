import { Wallet } from "lucide-react";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-6rem] h-72 w-72 -translate-x-1/2 rounded-full bg-[hsl(160_75%_55%)]/30 blur-3xl animate-float" />
        <div className="absolute bottom-[-8rem] right-[-4rem] h-80 w-80 rounded-full bg-[hsl(188_85%_60%)]/25 blur-3xl" />
        <div className="absolute bottom-10 left-[-5rem] h-64 w-64 rounded-full bg-[hsl(150_80%_60%)]/20 blur-3xl" />
      </div>

      <div className="animate-fade-up relative w-full max-w-[400px] rounded-3xl border border-white/60 bg-white/80 p-7 shadow-[0_30px_60px_-25px_hsl(160_60%_30%/0.45)] backdrop-blur-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="brand-gradient grid h-12 w-12 place-items-center rounded-2xl text-white shadow-lg shadow-primary/35 ring-4 ring-white/60">
            <Wallet className="h-5 w-5" />
          </span>
          <h1 className="text-gradient mt-3 text-xl font-bold tracking-tight">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {children}
      </div>
    </div>
  );
}
