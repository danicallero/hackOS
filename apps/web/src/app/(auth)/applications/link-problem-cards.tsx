"use client";

import type { ComponentProps } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import type { RetryProps } from "@/components/common/retry-button";
import type { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";

/** H15 */
export function FailedLinkCard({
  title,
  message,
  actionVariant,
  ...retry
}: {
  title: string;
  message: string;
  actionVariant?: ComponentProps<typeof Button>["variant"];
} & RetryProps<unknown>) {
  const { t } = useLocale();
  return (
    <AuthCard title={title} contentClassName="flex flex-col gap-3">
      <ContextualError message={message} {...retry} />
      <LinkButton variant={actionVariant} className="w-full" href="/my-applications">
        {t("myApplications")}
      </LinkButton>
    </AuthCard>
  );
}

/** H15 */
export function ExpiredLinkCard() {
  const { t } = useLocale();
  return (
    <FailedLinkCard title={t("confirmationExpiredTitle")} message={t("confirmationExpiredDesc")} />
  );
}
