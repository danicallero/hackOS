"use client";

import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * A route with nothing to show inside the app shell (not found, no access, failed
 * to load): the same title row as a record, left-aligned, with its way back
 * (docs/ui-standard.md §3 States). The illustrated `FullPageError` is only for
 * failures outside the shell.
 */
export function PageState({
  title,
  description,
  action,
  back,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  /** The parent the page belongs to; home by default. */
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
