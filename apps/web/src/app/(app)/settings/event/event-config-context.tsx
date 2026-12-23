"use client";

// One shared fetch; each category saves only its own fields (the API takes partial bodies), so
// saves cannot clobber each other.

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { createContext, useContext, useEffect } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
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
  retry: () => Promise<unknown>;
  /** So other tabs' previews stay current. */
  applyConfig: (next: EventConfig) => void;
}

const EventConfigContext = createContext<EventConfigContextValue | null>(null);

export function useEventSettingsResource(enabled = true) {
  const resource = useServerResource(
    ["event", "settings"],
    (signal) => api.get<EventConfig>("/api/event", { signal }),
    { enabled },
  );
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], resource.refresh, {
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

/** H48, H28: actionable instead of a blank tab while the snapshot loads or fails. */
export function EventConfigLoadState() {
  const { t } = useLocale();
  const { status, error, retry } = useEventConfig();

  if (status === "ready") return null;

  return status === "error" ? (
    <LoadFailure title={t("couldNotLoadEventSettings")} error={error} onRetry={retry} />
  ) : (
    <SkeletonRegion>
      <SkeletonForm fields={3} />
    </SkeletonRegion>
  );
}
