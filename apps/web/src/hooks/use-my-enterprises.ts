"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import type { Enterprise } from "@/lib/enterprises";

/** H44, H68, H72. */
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
