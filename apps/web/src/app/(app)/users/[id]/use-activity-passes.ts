"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";

export interface ActivityPass {
  id: number;
  activityId: number;
  activityName: string;
  category: string;
  loggedAt: string;
}

/** H25-H26: the RSVP rows and the list of passes share one read. */
export function useActivityPasses(userId: number) {
  const resource = useServerResource(["users", "activity", userId], (signal) =>
    api.get<{ passes: ActivityPass[] }>(`/api/users/${userId}/activity`, { signal }),
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], resource.refresh);
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_ACTIVITY_SCAN, EVENTS.DOMAIN_CHANGED],
    resource.refresh,
  );
  return resource;
}
