"use client";

import { FooterMascot } from "@/components/auth/footer-mascot";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { cn } from "@/lib/utils";

/**
 * H1-H5: the card is anchored at one height so its title does not jump between steps of a flow.
 * Controls take the prominent height (docs/ui-standard.md §2).
 */
export function AuthFrame({
  access = false,
  className,
  children,
}: {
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
