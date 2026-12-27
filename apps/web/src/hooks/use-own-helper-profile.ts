"use client";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import type { AvailabilityInterval, MyHelperProfile } from "@/lib/help-desk";

const helperPath = (subjectId?: number) =>
  subjectId === undefined ? "/api/me/helper-profile" : `/api/users/${subjectId}/helper-profile`;

/** H62: replaces every stated interval. */
export const saveAvailability = (intervals: AvailabilityInterval[], subjectId?: number) =>
  api.put<MyHelperProfile>(`${helperPath(subjectId)}/availability`, { intervals });

export const saveHelperProfile = (
  profile: {
    published: boolean;
    topicIds: number[];
    challengeIds?: number[];
    ownChallengesOnly?: boolean;
  },
  subjectId?: number,
) => api.put<MyHelperProfile>(helperPath(subjectId), profile);

/** H61. One key per person, so a save in My profile reaches every reader. */
export function useHelperProfileOf(subjectId?: number, enabled = true) {
  return useServerResource(
    subjectId === undefined ? ["helpdesk", "own-profile"] : ["helpdesk", "profile-of", subjectId],
    (signal) => api.get<MyHelperProfile>(helperPath(subjectId), { signal }),
    { enabled },
  );
}

/** H61. */
export const useOwnHelperProfile = () => useHelperProfileOf();
