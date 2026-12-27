"use client";

import type { ReactNode } from "react";
import { BackLink } from "@/components/common/back-link";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { useLocale } from "@/lib/i18n";

export function LegalPage({
  title,
  description,
  updatedAt,
  children,
}: {
  title: string;
  description: string;
  updatedAt: string;
  children: ReactNode;
}) {
  const { t } = useLocale();

  return (
    <div className="min-h-dvh">
      <PublicTopBar />

      <main
        id="main-content"
        tabIndex={-1}
        className="outline-none mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16"
      >
        <header className="border-b pb-8">
          <div className="mt-2 flex items-start gap-(--space-related)">
            <BackLink href="/" label={t("backHome")} className="max-md:-ms-2" />
            <h1 className="type-page-title text-balance">{title}</h1>
          </div>
          <p className="type-prose mt-4 text-pretty">{description}</p>
          <p className="text-muted-foreground mt-4 text-sm">
            {t("lastUpdated")}: {updatedAt}
          </p>
        </header>

        <article className="space-y-(--page-section-gap) py-10">{children}</article>
      </main>

      <PublicFooter />
    </div>
  );
}
