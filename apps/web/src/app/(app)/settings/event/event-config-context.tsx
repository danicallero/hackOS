"use client";

// Shared GET /api/event fetch so every settings category starts from the same
// snapshot without six duplicate requests, while each category still owns its
// own PUT (the API accepts partial bodies — fields it omits are left
// unchanged, so one category's save can never clobber another's edits).

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { createContext, useContext, useEffect } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { setEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { EventConfig } from "@/lib/types";

interface EventConfigContextValue {
  config: EventConfig | null;
  status: "loading" | "ready" | "error";
  error: string | null;
  retry: () => void;
  /** Merges a freshly-saved config into shared state so other tabs' previews stay current. */
  applyConfig: (next: EventConfig) => void;
}

const EventConfigContext = createContext<EventConfigContextValue | null>(null);

export function useEventSettingsResource(enabled = true) {
  const resource = useServerResource(
    ["event", "settings"],
    (signal) => api.get<EventConfig>("/api/event", { signal }),
    { enabled },
  );
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], resource.reload, {
    enabled,
  });
  return resource;
}

export function EventConfigProvider({
  children,
  enabled = true,
}: {
  children: React.ReactNode;
  enabled?: boolean;
}) {
  const { t } = useLocale();
  const {
    data: config,
    error: cause,
    reload: retry,
    mutate: applyConfig,
  } = useEventSettingsResource(enabled);
  const status = cause ? "error" : config ? "ready" : "loading";
  const error = cause ? apiErrorText(cause, t, t("couldNotLoadEventSettings")) : null;

  useEffect(() => {
    if (config) setEventTimeZone(config.timezone);
  }, [config]);

  return (
    <EventConfigContext.Provider value={{ config, status, error, retry, applyConfig }}>
      {children}
    </EventConfigContext.Provider>
  );
}

export function useEventConfig(): EventConfigContextValue {
  const ctx = useContext(EventConfigContext);
  if (!ctx) throw new Error("useEventConfig must be used within EventConfigProvider");
  return ctx;
}

/**
 * Keeps H48 schedule and H28 wallet settings actionable while their shared
 * event snapshot is loading or unavailable instead of rendering blank tabs.
 */
export function EventConfigLoadState() {
  const { t } = useLocale();
  const { status, error, retry } = useEventConfig();

  if (status === "ready") return null;

  // No title: the page heading already names the open section (DESIGN.md).
  return status === "error" ? (
    <ContextualError message={error ?? t("couldNotLoadEventSettings")} onRetry={retry} />
  ) : (
    <div className="space-y-4" role="status" aria-busy="true" aria-label={t("loading")}>
      <Skeleton className="h-[var(--control-height-default)] w-full" />
      <Skeleton className="h-[var(--control-height-default)] w-full" />
      <Skeleton className="h-[var(--control-height-default)] w-2/3" />
    </div>
  );
}
