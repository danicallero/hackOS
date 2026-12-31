"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { LoadFailure } from "@/components/common/load-failure";
import { MultiSelect } from "@/components/common/multi-select";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { HelperCard, HelpTopic } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useCan } from "@/lib/session";

const expireHelpdesk = () => expireServerStatePrefix(["helpdesk"]);

/** Read whole (in bounded pages) because the browser filters it. */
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
      // Unmounted help desk views must not treat their cached read as fresh.
      onEvent: expireHelpdesk,
      onResync: expireHelpdesk,
    },
  );
  const timeSensitive = ["helpers", "helper", "coverage"].includes(String(key[0]));
  useEffect(() => {
    if (!enabled || !timeSensitive) return;
    // H62, H67: a schedule boundary changes coverage without a domain mutation.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void resource.refetch();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, timeSensitive, resource.refetch]);
  // Don't wait for the stream after the caller's own mutation.
  const liveRefetch = resource.refetch;
  const refetch = useCallback(() => {
    expireHelpdesk();
    return liveRefetch();
  }, [liveRefetch]);
  return { ...resource, refetch };
}
export function HelpdeskError({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  return <LoadFailure title={t("helpDeskLoadError")} error={error} onRetry={retry} />;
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
  /** The API refuses ineligible people. */
  allowAdd?: boolean;
}) {
  const { t } = useLocale();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);
  const resource = useServerResource(["helpdesk", "topics", q, allowAdd], (signal) =>
    api.get<{ topics: HelpTopic[] }>("/api/helpdesk/topics", {
      signal,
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
      resource.refresh();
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
                  if (!q) void resource.reload();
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
      {createError ? (
        <ContextualError message={apiErrorText(createError, t, t("helpDeskSaveError"))} />
      ) : null}
      {resource.error ? (
        <ContextualError
          message={apiErrorText(resource.error, t, t("helpDeskLoadError"))}
          error={resource.error}
          onRetry={resource.reload}
        />
      ) : null}
    </div>
  );
}
