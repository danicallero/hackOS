"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { RetryButton } from "@/components/common/retry-button";
import { StateColumn } from "@/components/common/state-column";
import { PublicTopBar } from "@/components/layout/public-top-bar";
import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";

/** `onRetry` only where a retry can help. */
export function FullPageError({
  kind,
  onRetry,
}: {
  kind: "not-found" | "unexpected";
  onRetry?: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const isNotFound = kind === "not-found";

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <PublicTopBar />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <StateColumn
          art={isNotFound ? "lost" : "warning"}
          title={t(isNotFound ? "pageNotFound" : "pageCouldNotLoad")}
          description={t(isNotFound ? "pageNotFoundDescription" : "pageCouldNotLoadDescription")}
        >
          {onRetry && <RetryButton variant="default" onRetry={onRetry} />}
          <LinkButton variant={onRetry ? "outline" : "default"} href="/">
            <ArrowLeftIcon aria-hidden="true" />
            {t("backToHome")}
          </LinkButton>
        </StateColumn>
      </main>
    </div>
  );
}
