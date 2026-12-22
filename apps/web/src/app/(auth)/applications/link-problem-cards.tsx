"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** H15 */
export function FailedLinkCard({
  title,
  message,
  onRetry,
  actionVariant,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  actionVariant?: ComponentProps<typeof Button>["variant"];
}) {
  const { t } = useLocale();
  return (
    <AuthCard title={title} contentClassName="flex flex-col gap-3">
      <ContextualError message={message} onRetry={onRetry} />
      <Button asChild variant={actionVariant} className="w-full">
        <Link href="/my-applications">{t("goToApplications")}</Link>
      </Button>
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
