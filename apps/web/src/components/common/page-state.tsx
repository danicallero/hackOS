"use client";

import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/** docs/ui-standard.md §3 States: `FullPageError` is only for failures outside the shell. */
export function PageState({
  title,
  description,
  action,
  back,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  /** Home by default. */
  back?: { href: string; label: string };
}) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const signedIn = status === "authenticated";
  return (
    <PageLayout width="reading">
      <PageHeader
        context={
          <BackLink
            href={back?.href ?? (signedIn ? "/event" : "/")}
            label={back?.label ?? t("home")}
          />
        }
        title={title}
        reserveNavigation={signedIn}
      />
      <EmptyState inline title={description} action={action} />
    </PageLayout>
  );
}
