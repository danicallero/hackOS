"use client";

import { CardMascot, FooterMascot } from "@/components/auth/footer-mascot";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { cn } from "@/lib/utils";

/**
 * H1-H5: the card is anchored at one height so its title does not jump between steps of a flow: the
 * one that centres the sign-in card. Taller cards grow downwards.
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
    <div className="bg-background relative flex min-h-dvh flex-col overflow-hidden">
      <PublicTopBar access={access} />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className={cn(
          // Above the footer, so the mascots walk behind the card.
          "relative z-raised flex flex-1 items-start justify-center px-4 pt-14 pb-16 outline-none md:pt-[max(2.5rem,calc(50dvh-17.5rem))]",
          "[--control-height-default:var(--control-height-prominent)]",
          className,
        )}
      >
        <CardMascot />
        {children}
      </main>
      <PublicFooter mascot={<FooterMascot />} />
    </div>
  );
}
