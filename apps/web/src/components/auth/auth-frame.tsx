"use client";

import { FooterMascot } from "@/components/auth/footer-mascot";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { cn } from "@/lib/utils";

/**
 * Frame of every single-card public screen (H1-H5, certificate check, company
 * tags): top bar, the card anchored at one height so its title does not jump
 * between steps of a flow, and the legal footer. Controls take the prominent
 * height here (docs/ui-standard.md §2).
 */
export function AuthFrame({
  access = false,
  className,
  children,
}: {
  /** Show the sign-in entry in the top bar. */
  access?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-shell relative flex min-h-dvh flex-col overflow-hidden">
      <PublicTopBar access={access} />
      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          "flex flex-1 items-start justify-center px-4 pt-10 pb-16 outline-none md:pt-20",
          "[--control-height-default:var(--control-height-prominent)]",
          className,
        )}
      >
        {children}
      </main>
      <PublicFooter mascot={<FooterMascot />} />
    </div>
  );
}
