"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { isNavItemVisible, type NavItem } from "@/lib/nav";
import { fetchPublicEvent, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { useSessionContext } from "@/lib/session";

/** Sidebar visibility predicate (H8/H55), shared with quick search (#1182). */
export function useNavVisibility() {
  const { can, canAny, me, isPureApplicant } = useSessionContext();
  const { data: event } = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent, {
    enabled: isPureApplicant,
  });
  // A representative sees My applications only once they have one (H55).
  const { data: applications } = useServerResource(
    ["me-applications", "nav"],
    (signal) => api.get<{ responses: unknown[] }>("/api/me/applications", { signal }),
    { enabled: me?.isSponsorRep === true },
  );
  // Project staff browse before the opening, and a past edition's gallery is public.
  const hasGallery =
    canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) ||
    me?.edition?.isCurrent === false ||
    (event?.projectGalleryAudience === "public" && !!event.projectGalleryOpensAt);
  return (item: NavItem) =>
    isNavItemVisible(item, {
      can,
      canAny,
      isEnterpriseJudge: me?.isEnterpriseJudge ?? false,
      isSponsorRep: me?.isSponsorRep ?? false,
      isPureApplicant,
      // Default true while `me` is still loading, matching isPureApplicant's
      // "show, then narrow down" pattern so the sidebar doesn't flash empty.
      hasProject: me ? me.hasProject || me.canCreateProject : true,
      hasGallery,
      hasQueueItems: me ? me.hasQueueItems : true,
      hasApplications: (applications?.responses.length ?? 0) > 0,
      hasStatisticsPanels: me ? me.hasStatisticsPanels : true,
    });
}
