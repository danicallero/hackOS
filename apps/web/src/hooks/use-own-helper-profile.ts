"use client";
import type { MyHelperProfile } from "@/app/(app)/help-desk/model";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";

/** H61. One key per person, so a save in My profile reaches every reader. */
export function useHelperProfileOf(subjectId?: number, enabled = true) {
  return useServerResource(
    subjectId === undefined ? ["helpdesk", "own-profile"] : ["helpdesk", "profile-of", subjectId],
    (signal) =>
      api.get<MyHelperProfile>(
        subjectId === undefined
          ? "/api/me/helper-profile"
          : `/api/users/${subjectId}/helper-profile`,
        { signal },
      ),
    { enabled },
  );
}

/** H61. */
export const useOwnHelperProfile = () => useHelperProfileOf();
