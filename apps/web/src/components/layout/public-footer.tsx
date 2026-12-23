"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** A `mascot` stands on the footer's top line. */
export function PublicFooter({ mascot }: { mascot?: ReactNode }) {
  const { t } = useLocale();
  return (
    <footer className={cn("text-muted-foreground relative border-t text-sm", mascot && "bg-card")}>
      {mascot}
      <nav
        aria-label={t("legalLinksLabel")}
        className="mx-auto flex w-full max-w-7xl flex-wrap justify-center gap-x-(--space-within-section) gap-y-1 px-4 py-6 sm:px-6"
      >
        <Link
          className="inline-flex min-h-(--target-min) items-center underline underline-offset-4 hover:text-foreground"
          href="/terms"
        >
          {t("termsAndConditions")}
        </Link>
        <Link
          className="inline-flex min-h-(--target-min) items-center underline underline-offset-4 hover:text-foreground"
          href="/privacy"
        >
          {t("privacyPolicy")}
        </Link>
      </nav>
    </footer>
  );
}
