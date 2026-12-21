"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import Link from "next/link";
import { StateColumn } from "@/components/common/state-column";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/**
 * A route that fails outside the app shell: unknown URLs and crashes, under the
 * public top bar, with the way home (H55). `onRetry` only where a retry can help.
 */
export function FullPageError({
  kind,
  onRetry,
}: {
  kind: "not-found" | "unexpected";
  onRetry?: () => void;
}) {
  const { t } = useLocale();
  const isNotFound = kind === "not-found";

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <PublicTopBar />
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <StateColumn
          art={isNotFound ? "search" : "warning"}
          title={t(isNotFound ? "pageNotFound" : "pageCouldNotLoad")}
          description={t(isNotFound ? "pageNotFoundDescription" : "pageCouldNotLoadDescription")}
        >
          {onRetry && (
            <Button type="button" onClick={onRetry}>
              {t("retry")}
            </Button>
          )}
          <Button asChild variant={onRetry ? "outline" : "default"}>
            <Link href="/">
              <ArrowLeftIcon aria-hidden="true" />
              {t("backToHome")}
            </Link>
          </Button>
        </StateColumn>
      </main>
    </div>
  );
}
