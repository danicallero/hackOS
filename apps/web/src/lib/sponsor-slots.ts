import type { Language } from "@hackos/shared/locale";
import type { I18nText } from "@hackos/shared/questions";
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
  locationI18n?: I18nText | null;
  claimedBy: { id: number; name: string } | null;
  /** Null when another company holds the slot (H68). */
  content: (SlotText & { activityId: number | null; type: string | null }) | null;
}

/** Shown to companies as context, such as a meal. */
export interface SponsorReference extends SlotText {
  id: number;
  startsAt: string;
  endsAt: string;
  location: string | null;
  locationI18n?: I18nText | null;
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
  /** Booked with it, or swapped for the hour it had; without one it is a draft (H68). */
  scheduleId?: number;
}

/** H50: a new talk says what it is written in; an edited one keeps its language. */
export type NewSponsorActivity = SponsorActivityInput & { titleLanguage: Language };

export interface SponsorWorkspace {
  enterpriseId: number;
  representatives: Speaker[];
  claimsLeft: number;
  talksLeft: number;
  references: SponsorReference[];
  slots: SponsorSlot[];
  activities: SponsorActivity[];
}

/** A company whose talks the viewer may write (H69). */
export interface TalkCompany {
  id: number;
  name: string;
  representatives: Speaker[];
  /** Null when the viewer assigns hours, which the cap does not bind (H68). */
  claimsLeft: number | null;
  /** Drafts count: a company has no more talks than hours it can hold (H68). */
  talksLeft: number;
}

// H68, H69
export interface SponsorProgrammeData extends Pick<SponsorWorkspace, "references" | "slots"> {
  companies: TalkCompany[];
  activities: (SponsorActivity & { enterprise: { id: number; name: string } })[];
}

// H68
export interface AssignmentCompany {
  id: number;
  name: string;
  activities: { id: number; title: string; scheduleId: number | null; content: SlotContent }[];
}

export interface SlotContent {
  title: string;
  description: string | null;
  type: string | null;
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
  guestSpeakers: string[];
  speakers: { userId: number; name: string; photoUrl: string | null }[];
}

async function workspaceOf(id: number): Promise<SponsorWorkspace> {
  const base = `/api/enterprises/${id}`;
  const [slots, activities] = await Promise.all([
    api.get<
      Pick<
        SponsorWorkspace,
        "representatives" | "claimsLeft" | "talksLeft" | "references" | "slots"
      >
    >(`${base}/slots`),
    api.get<{ activities: SponsorActivity[] }>(`${base}/activities`),
  ]);
  return { enterpriseId: id, ...slots, ...activities };
}

export const sponsorSlotsApi = {
  workspaceOf,
  programme: (signal?: AbortSignal) =>
    api.get<SponsorProgrammeData>("/api/schedule/sponsor-slots", { signal }),
  /** H71 */
  others: (enterpriseId: number, signal?: AbortSignal) =>
    api.get<Pick<SponsorProgrammeData, "activities">>(
      `/api/sponsor-activities?enterpriseId=${enterpriseId}`,
      { signal },
    ),
  claim: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/claim`),
  release: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/release`),
  createActivity: (enterpriseId: number, input: NewSponsorActivity) =>
    api.post<{ id: number }>(`/api/enterprises/${enterpriseId}/activities`, { ...input }),
  updateActivity: (enterpriseId: number, id: number, input: SponsorActivityInput) =>
    api.patch<{ id: number }>(`/api/enterprises/${enterpriseId}/activities/${id}`, { ...input }),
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
