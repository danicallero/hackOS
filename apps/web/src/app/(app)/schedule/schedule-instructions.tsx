"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ContextualError } from "@/components/common/contextual-error";
import { PageInstructions } from "@/components/common/page-instructions";
import type { SponsorPage } from "@/components/common/sponsor-page-settings";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/** H68/H71: the schedule page's instructions, for whoever the sponsor portal admits. */
export function useScheduleInstructions(enabled: boolean) {
  const { t } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    (signal) => api.get<SponsorPage>("/api/sponsor-pages/schedule", { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["sponsor-pages", "schedule"], enabled },
  );
  const transient = !(error instanceof ApiError) || error.status >= 500 || error.status === 429;
  const notice = data ? (
    <PageInstructions page="schedule" body={data.body} dueDate={data.dueDate} />
  ) : error ? (
    <ContextualError
      message={apiErrorText(error, t, t("couldNotLoadInstructions"))}
      onRetry={transient ? () => refetch() : undefined}
    />
  ) : null;
  // `settled` lets a page hold its content until the notice can sit above it without pushing it down (H72).
  const settled = !enabled || data !== null || error !== null;
  return { settings: data, notice, settled, refetch: () => refetch() };
}
