"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { Enterprise } from "@/app/(app)/enterprises/shared";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";

/** Every company the signed-in representative acts for in the viewed edition, by name (H44, H68, H72). */
export function useMyEnterprises({ enabled = true }: { enabled?: boolean } = {}) {
  return useLiveQuery(
    async (signal) =>
      (await api.get<{ enterprises: Enterprise[] }>("/api/enterprises/mine", { signal }))
        .enterprises,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprises", "mine"], enabled },
  );
}
