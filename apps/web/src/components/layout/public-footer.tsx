"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale } from "@/lib/i18n";

/** Legal links closing every public surface; same container and type as `PublicTopBar`. A `mascot` stands on the footer's top line. */
export function PublicFooter({ mascot }: { mascot?: ReactNode }) {
  const { t } = useLocale();
  return (
    <footer className="text-muted-foreground relative border-t text-sm">
      {mascot}
      <nav
        aria-label={t("legalLinksLabel")}
        className="mx-auto flex w-full max-w-7xl flex-wrap justify-center gap-x-(--page-section-gap) gap-y-1 px-4 py-6 sm:px-6"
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
