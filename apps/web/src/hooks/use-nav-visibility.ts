"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNavItemVisible, type NavItem } from "@/lib/nav";
import { fetchPublicEvent, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { useSessionContext } from "@/lib/session";

/** H8/H55, #1182. */
export function useNavVisibility() {
  const { can, canAny, me, isPureApplicant } = useSessionContext();
  const { data: event } = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent, {
    enabled: isPureApplicant,
  });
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
      // True while `me` loads so the sidebar does not flash empty.
      hasProject: me ? me.hasProject || me.canCreateProject : true,
      hasGallery,
      hasQueueItems: me ? me.hasQueueItems : true,
      hasStatisticsPanels: me ? me.hasStatisticsPanels : true,
    });
}
