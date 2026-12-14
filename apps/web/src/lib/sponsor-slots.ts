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
}

export interface SponsorWorkspace {
  enterpriseId: number;
  representatives: Speaker[];
  claimLimit: number;
  references: SponsorReference[];
  slots: SponsorSlot[];
  activities: SponsorActivity[];
}

async function workspace(): Promise<SponsorWorkspace> {
  const { id } = await api.get<{ id: number }>("/api/enterprises/mine");
  const base = `/api/enterprises/${id}`;
  const [slots, activities] = await Promise.all([
    api.get<Pick<SponsorWorkspace, "representatives" | "claimLimit" | "references" | "slots">>(
      `${base}/slots`,
    ),
    api.get<{ activities: SponsorActivity[] }>(`${base}/activities`),
  ]);
  return { enterpriseId: id, ...slots, ...activities };
}

export const sponsorSlotsApi = {
  workspace,
  claim: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/claim`),
  place: (enterpriseId: number, slotId: number, activityId: number) =>
    api.put(`/api/enterprises/${enterpriseId}/slots/${slotId}/activity`, { activityId }),
  release: (enterpriseId: number, slotId: number) =>
    api.post(`/api/enterprises/${enterpriseId}/slots/${slotId}/release`),
  createActivity: (enterpriseId: number, input: SponsorActivityInput) =>
    api.post<{ id: number }>(`/api/enterprises/${enterpriseId}/activities`, { ...input }),
  updateActivity: (enterpriseId: number, id: number, input: SponsorActivityInput) =>
    api.patch<{ id: number }>(`/api/enterprises/${enterpriseId}/activities/${id}`, { ...input }),
  deleteActivity: (enterpriseId: number, id: number) =>
    api.delete(`/api/enterprises/${enterpriseId}/activities/${id}`),
  releaseAsStaff: (slotId: number) => api.post(`/api/schedule/${slotId}/release`),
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
