"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { MultiSelect } from "@/components/common/multi-select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useCan } from "@/lib/session";
import type { HelperCard, HelpTopic } from "./model";

const expireHelpdesk = () => expireServerStatePrefix(["helpdesk"]);

/** The directory is filtered in the browser, so it is read whole, one bounded page at a time. */
export function loadHelpers(signal?: AbortSignal): Promise<{ helpers: HelperCard[] }> {
  return loadAllPages((page) =>
    api
      .get<{ helpers: HelperCard[]; total: number }>("/api/helpdesk/helpers", {
        signal,
        query: page,
      })
      .then(({ helpers, total }) => ({ items: helpers, total })),
  ).then((helpers) => ({ helpers }));
}

export function useHelpdesk<T>(
  key: readonly (string | number)[],
  path: string,
  enabled = true,
  load?: (signal?: AbortSignal) => Promise<T>,
) {
  const resource = useLiveQuery(
    (signal) => (load ? load(signal) : api.get<T>(path, { signal })),
    domainScope(SSE_TOPICS.HELPDESK),
    [EVENTS.DOMAIN_CHANGED, EVENTS.HELPDESK_REQUEST_CHANGED],
    {
      resourceKey: ["helpdesk", ...key],
      enabled,
      // A change also reaches help desk views that are not mounted now (the
      // list behind a request's page): their cached read must not look fresh
      // when the person goes back to them.
      onEvent: expireHelpdesk,
      onResync: expireHelpdesk,
    },
  );
  const timeSensitive = ["helpers", "helper", "coverage"].includes(String(key[0]));
  useEffect(() => {
    if (!enabled || !timeSensitive) return;
    // H62/H67: a schedule boundary changes coverage without a domain mutation.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") resource.refetch();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, timeSensitive, resource.refetch]);
  // The caller's own refetch follows its mutation; do not wait for the stream to say so.
  const liveRefetch = resource.refetch;
  const refetch = useCallback(() => {
    expireHelpdesk();
    liveRefetch();
  }, [liveRefetch]);
  return { ...resource, refetch };
}
export function HelpdeskError({
  error,
  retry,
  fallback = "helpDeskLoadError",
}: {
  error: unknown;
  retry?: () => void;
  fallback?: MessageKey;
}) {
  const { t } = useLocale();
  return <ContextualError message={apiErrorText(error, t, t(fallback))} onRetry={retry} />;
}
export function HelpdeskLoading() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 300);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className="space-y-4" aria-busy="true">
      {[1, 2, 3].map((n) => (
        <Skeleton key={n} className="h-24 w-full" />
      ))}
    </div>
  );
}
export function TopicsPicker({
  value,
  onChange,
  disabled,
  id,
  allowAdd = false,
}: {
  value: HelpTopic[];
  onChange: (topics: HelpTopic[]) => void;
  disabled?: boolean;
  id?: string;
  /** Support profile only: eligible people may add topics to the catalog (the API refuses others). */
  allowAdd?: boolean;
}) {
  const { t } = useLocale();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);
  const resource = useServerResource(["helpdesk", "topics", q, allowAdd], (signal) =>
    api.get<{ topics: HelpTopic[] }>("/api/helpdesk/topics", {
      signal,
      // A request form only offers what a helper in the venue can help with.
      query: { q, limit: 50, available: allowAdd ? undefined : "1" },
    }),
  );
  const canOffer = useCan(CAPABILITIES.HELPDESK_OFFER);
  const canRequest = useCan(CAPABILITIES.HELPDESK_REQUEST);
  const canReadCoverage = useCan(CAPABILITIES.HELPDESK_COVERAGE);
  useLiveReload(
    domainScope(SSE_TOPICS.HELPDESK),
    [EVENTS.DOMAIN_CHANGED],
    () => {
      expireServerStatePrefix(["helpdesk", "topics"]);
      resource.reload();
    },
    { enabled: canOffer || canRequest || canReadCoverage },
  );
  const options = [
    ...new Map(
      [...value, ...(resource.data?.topics ?? [])].map((topic) => [topic.id, topic]),
    ).values(),
  ];
  return (
    <div className="space-y-2">
      <MultiSelect
        id={id}
        aria-label={id ? undefined : t("helpDeskCategory")}
        disabled={disabled}
        options={options.map((topic) => ({ value: String(topic.id), label: topic.name }))}
        value={value.map((topic) => String(topic.id))}
        onChange={(ids) =>
          onChange(
            ids.map((id) => options.find((topic) => String(topic.id) === id)!).filter(Boolean),
          )
        }
        creating={creating}
        searchPlaceholder={t(allowAdd ? "helpDeskFindOrAddCategory" : "helpDeskFindCategory")}
        onCreateOption={
          allowAdd
            ? async (name) => {
                setCreating(true);
                setCreateError(null);
                try {
                  const result = await api.post<{ topic: HelpTopic }>("/api/helpdesk/topics", {
                    name,
                  });
                  onChange([
                    ...value.filter((topic) => topic.id !== result.topic.id),
                    result.topic,
                  ]);
                  expireServerStatePrefix(["helpdesk", "topics"]);
                  setQ("");
                  if (!q) resource.reload();
                } catch (error) {
                  setCreateError(error);
                } finally {
                  setCreating(false);
                }
              }
            : undefined
        }
        searchQuery={q}
        onSearchChange={setQ}
        placeholder={t(allowAdd ? "selectPlaceholder" : "helpDeskOther")}
      />
      {createError ? <HelpdeskError error={createError} /> : null}
      {resource.error ? <HelpdeskError error={resource.error} retry={resource.reload} /> : null}
    </div>
  );
}
/** H61: who the person is on the support team, as a capsule; the company stays in the text. */
export function RolePill({ role }: { role: string | null }) {
  return role ? <Badge variant="secondary">{role}</Badge> : null;
}
