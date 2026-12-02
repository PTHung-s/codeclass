import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background p-6 text-foreground lg:p-8">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

export function AuthBrand() {
  return (
    <Link to="/login" className="mb-8 flex w-fit items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
      <img src="/codeclass-mark-round.png?v=round-1" alt="" className="h-8 w-8" />
      CodeClass
    </Link>
  );
}
