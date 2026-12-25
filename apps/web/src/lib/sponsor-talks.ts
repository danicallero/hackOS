import type { SponsorActivity, SponsorSlot, SponsorWorkspace } from "@/lib/sponsor-slots";

/** H68, H69 */
export interface SponsorTalk {
  /** Named where talks of several companies are listed. */
  company?: { id: number; name: string };
  slot: SponsorSlot | null;
  activity: SponsorActivity | null;
}

const isEmptyHourOf = (slot: SponsorSlot, companyId: number) =>
  slot.claimedBy?.id === companyId && !slot.content?.activityId;

/** The hours a talk can take besides the one it has: the company's empty ones and the free ones. */
export function hoursToGive(slots: SponsorSlot[], companyId: number, canBook: boolean) {
  return slots.filter((slot) => (slot.claimedBy ? isEmptyHourOf(slot, companyId) : canBook));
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
