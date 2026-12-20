import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { TrophyIcon } from "@phosphor-icons/react/dist/ssr/Trophy";
import { UserCheckIcon } from "@phosphor-icons/react/dist/ssr/UserCheck";
import type { MessageKey } from "./i18n";

export type SponsorLogisticsTab = "merch" | "challenges" | "rsvp" | "schedule";

export interface SponsorLogisticsView {
  tab: SponsorLogisticsTab;
  title: MessageKey;
  icon: PhosphorIcon;
  /** Any of these opens the view with every company's data (H8, H55). */
  staff: Capability[];
}

export const SPONSOR_LOGISTICS_VIEWS: readonly SponsorLogisticsView[] = [
  {
    tab: "merch",
    title: "sponsorMerch",
    icon: PackageIcon,
    staff: [CAPABILITIES.SPONSORS_MANAGE],
  },
  {
    tab: "challenges",
    title: "challenges",
    icon: TrophyIcon,
    staff: [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.CHALLENGES_MANAGE],
  },
  {
    tab: "rsvp",
    title: "rsvpOverviewTitle",
    icon: UserCheckIcon,
    staff: [CAPABILITIES.LOGISTICS_STATS],
  },
  {
    tab: "schedule",
    title: "sponsorScheduleTab",
    icon: CalendarDotsIcon,
    staff: [CAPABILITIES.SCHEDULE_MANAGE, CAPABILITIES.SPONSORS_MANAGE],
  },
];

export function sponsorLogisticsHref(tab: SponsorLogisticsTab, companyId?: string | number) {
  const company = Number(companyId) > 0 ? `&company=${Number(companyId)}` : "";
  return `/sponsor-logistics?tab=${tab}${company}`;
}

/** Where staff find each portal view: the object's own list (object-first IA). */
export function staffHomeHref(tab: SponsorLogisticsTab, companyId?: number) {
  const company = companyId ? `company=${companyId}` : "";
  switch (tab) {
    case "merch":
      return `/enterprises?view=merch${company && `&${company}`}`;
    case "challenges":
      return `/challenges${company && `?${company}`}`;
    case "rsvp":
      return "/schedule?view=rsvp";
    case "schedule":
      return "/schedule?view=talks";
  }
}

/**
 * The views a person can open and whose data each shows: every company's for
 * staff, their own company's for a member. Decided per view, so a member who
 * is also staff for one thing keeps their company's side of the rest (H55).
 */
export function sponsorLogisticsViews(ctx: {
  canAny: (...capabilities: Capability[]) => boolean;
  isSponsorRep: boolean;
}) {
  return SPONSOR_LOGISTICS_VIEWS.flatMap((view) => {
    const staff = ctx.canAny(...view.staff);
    if (!staff && !ctx.isSponsorRep) return [];
    return [{ ...view, scope: staff ? ("all" as const) : ("company" as const) }];
  });
}
