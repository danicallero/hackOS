"use client";

import { usePathname } from "next/navigation";
import { AuthBackdrop } from "@/components/auth/auth-backdrop";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { cn } from "@/lib/utils";

/**
 * Shell for unauthenticated flows (H1-H5): centered card on the edition's sky canvas, the brand flyer perched on its corner
 * under the shared public top bar. Every auth screen renders inside it.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const confirmation = pathname === "/applications/confirm";
  const claim = pathname === "/claim-account";
  const duplicate = pathname === "/applications/duplicate";
  return (
    <div className="bg-[var(--hackos-auth-canvas)] relative flex min-h-dvh flex-col overflow-hidden">
      <PublicTopBar access={false} />
      <main
        id="main-content"
        tabIndex={-1}
        className="outline-none flex flex-1 items-center justify-center px-4 py-10"
      >
        <div
          className={cn(
            "relative w-full",
            confirmation ? "max-w-3xl" : duplicate ? "max-w-2xl" : claim ? "max-w-xl" : "max-w-md",
          )}
        >
          {children}
          <AuthBackdrop />
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
