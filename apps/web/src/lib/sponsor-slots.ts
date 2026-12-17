import type { Language } from "@hackos/shared/locale";
import { api } from "./api";

interface Speaker {
  userId: number;
  name: string;
}

interface SlotText {
  title: string;
  description: string | null;
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
}

export interface SponsorSlot {
  id: number;
  startsAt: string;
  endsAt: string;
  location: string | null;
  claimedBy: { id: number; name: string } | null;
  /** Null when another company holds the slot (H68). */
  content: (SlotText & { activityId: number | null; type: string | null }) | null;
}

/** An item staff chose to show companies as context, such as a meal. */
export interface SponsorReference extends SlotText {
  id: number;
  startsAt: string;
  endsAt: string;
  location: string | null;
  type: string | null;
}

export interface SponsorActivity extends SlotText {
  id: number;
  scheduleId: number | null;
  type: string | null;
  guestSpeakers: string[];
  speakers: Speaker[];
}

export interface SponsorActivityInput {
  title: string;
  description: string | null;
  type: string;
  guestSpeakers: string[];
  speakerUserIds: number[];
  /** The hour it takes: booked with it, or swapped for the one it had (H68). */
  scheduleId?: number;
}

export interface SponsorWorkspace {
  enterpriseId: number;
  representatives: Speaker[];
  claimsLeft: number;
  references: SponsorReference[];
  slots: SponsorSlot[];
  activities: SponsorActivity[];
}

/** Every company's hours and talks, as the organisation sees them (H68, H69). */
export interface SponsorProgrammeData extends Pick<SponsorWorkspace, "references" | "slots"> {
  activities: (SponsorActivity & { enterprise: { id: number; name: string } })[];
}

/** H68: a company staff can give a slot to, with the activities it could place there. */
export interface AssignmentCompany {
  id: number;
  name: string;
  activities: { id: number; title: string; scheduleId: number | null; content: SlotContent }[];
}

/** What an activity, or an empty slot, says in the programme. */
export interface SlotContent {
  title: string;
  description: string | null;
  type: string | null;
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
  guestSpeakers: string[];
  speakers: { userId: number; name: string }[];
}

async function workspace(): Promise<SponsorWorkspace> {
  const { id } = await api.get<{ id: number }>("/api/enterprises/mine");
  return workspaceOf(id);
}

async function workspaceOf(id: number): Promise<SponsorWorkspace> {
  const base = `/api/enterprises/${id}`;
  const [slots, activities] = await Promise.all([
    api.get<Pick<SponsorWorkspace, "representatives" | "claimsLeft" | "references" | "slots">>(
      `${base}/slots`,
    ),
    api.get<{ activities: SponsorActivity[] }>(`${base}/activities`),
  ]);
  return { enterpriseId: id, ...slots, ...activities };
}

const once = () => ({ headers: { "Idempotency-Key": crypto.randomUUID() } });

export const sponsorSlotsApi = {
  workspace,
  workspaceOf,
  programme: (signal?: AbortSignal) =>
    api.get<SponsorProgrammeData>("/api/schedule/sponsor-slots", { signal }),
  others: (signal?: AbortSignal) =>
    api.get<Pick<SponsorProgrammeData, "activities">>("/api/sponsor-activities", { signal }),
  claim: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/claim`, undefined, once()),
  release: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/release`, undefined, once()),
  createActivity: (enterpriseId: number, input: SponsorActivityInput) =>
    api.post<{ id: number }>(`/api/enterprises/${enterpriseId}/activities`, { ...input }, once()),
  updateActivity: (enterpriseId: number, id: number, input: SponsorActivityInput) =>
    api.patch<{ id: number }>(
      `/api/enterprises/${enterpriseId}/activities/${id}`,
      { ...input },
      once(),
    ),
  deleteActivity: (enterpriseId: number, id: number) =>
    api.delete(`/api/enterprises/${enterpriseId}/activities/${id}`),
  assignmentOptions: (slotId: number) =>
    api.get<{ companies: AssignmentCompany[]; emptyContent: SlotContent | null }>(
      `/api/schedule/${slotId}/assignment-options`,
    ),
  assignAsStaff: (
    slotId: number,
    input: { enterpriseId: number | null; activityId?: number | null },
  ) => api.put<{ id: number }>(`/api/schedule/${slotId}/assignment`, { ...input }),
  companyLimits: () =>
    api.get<{ companies: { id: number; name: string; claimLimit: number | null }[] }>(
      "/api/schedule/slot-settings/enterprises",
    ),
  setCompanyLimit: (enterpriseId: number, claimLimit: number | null) =>
    api.put(`/api/schedule/slot-settings/enterprises/${enterpriseId}`, { claimLimit }),
  claimLimit: () => api.get<{ claimLimit: number }>("/api/schedule/slot-settings"),
  setClaimLimit: (claimLimit: number) =>
    api.put<{ claimLimit: number }>("/api/schedule/slot-settings", { claimLimit }),
};
