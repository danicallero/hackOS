import type { SponsorActivity, SponsorSlot, SponsorWorkspace } from "@/lib/sponsor-slots";

/** H68, H69 */
export interface SponsorTalk {
  company?: string;
  slot: SponsorSlot | null;
  activity: SponsorActivity | null;
}

export function companyTalks({ enterpriseId, slots, activities }: SponsorWorkspace): SponsorTalk[] {
  return [
    ...slots
      .filter((slot) => slot.claimedBy?.id === enterpriseId)
      .map((slot) => ({
        slot,
        activity: activities.find((activity) => activity.scheduleId === slot.id) ?? null,
      })),
    ...activities
      .filter((activity) => activity.scheduleId === null)
      .map((activity) => ({ slot: null, activity })),
  ];
}
