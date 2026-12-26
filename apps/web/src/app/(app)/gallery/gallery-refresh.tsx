"use client";

import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { PUBLIC_REFRESH_JITTER_MS } from "@/hooks/refresh-jitter";
import { useJitteredCallback } from "@/hooks/use-jittered-callback";
import { useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { useEventSource } from "@/lib/use-event-source";

/**
 * H17, H60: the streams carry no payload; refetches are answered by the server's
 * shared gallery cache.
 */
export function GalleryRefresh({ language: written }: { language: Language }) {
  const router = useRouter();
  const { language } = useLocale();
  const refreshNow = useCallback(() => router.refresh(), [router]);
  // H50: the server writes this page in the cookie's language, so another one asks for it again.
  useEffect(() => {
    const ready = document.documentElement.dataset.localeReady === "true";
    if (ready && language !== written) refreshNow();
  }, [language, written, refreshNow]);
  const refresh = useJitteredCallback(refreshNow, PUBLIC_REFRESH_JITTER_MS);
  useEventSource(REALTIME_SCOPES.PUBLIC_CONTENT, {
    events: [EVENTS.DATA_CHANGED],
    onEvent: refresh,
    onResync: refresh,
  });
  useEventSource(domainScope(SSE_TOPICS.PROJECTS), {
    events: [EVENTS.DOMAIN_CHANGED],
    onEvent: refresh,
    onResync: refresh,
  });
  useEventSource(domainScope(SSE_TOPICS.DIRECTORY), {
    events: [EVENTS.DOMAIN_CHANGED],
    onEvent: refresh,
    onResync: refresh,
  });
  return null;
}
