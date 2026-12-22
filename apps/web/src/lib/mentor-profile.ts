import { CAPABILITIES } from "@hackos/shared/capabilities";
import { MENTOR_PROFILE_CAPABILITY } from "@hackos/shared/onboarding";
import { api } from "./api";
import type { Me } from "./types";

export interface MentorProfile {
  eligible: boolean;
  published: boolean;
  /** Shown when the person is scanned. */
  expertise: { id: number; label: string }[];
}

export const MENTOR_PROFILE_PATH = "/api/me/mentor-profile";

const mentorPath = (subjectId?: number) =>
  subjectId === undefined ? MENTOR_PROFILE_PATH : `/api/users/${subjectId}/mentor-profile`;

export const readMentorProfile = (signal?: AbortSignal, subjectId?: number) =>
  api.get<MentorProfile>(mentorPath(subjectId), { signal });

export const saveMentorProfile = (published: boolean, subjectId?: number) =>
  api.put<MentorProfile>(mentorPath(subjectId), { published });

/** Only a hint from the session: the API's `eligible` is the authority. */
export function canOfferHelp(me: Pick<Me, "capabilities">): boolean {
  return (
    me.capabilities.includes(MENTOR_PROFILE_CAPABILITY) ||
    me.capabilities.includes(CAPABILITIES.ADMIN_ALL)
  );
}
