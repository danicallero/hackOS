"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { AvailabilityEditor } from "@/app/(app)/help-desk/availability-editor";
import { MentorProfileEditor } from "@/components/profile/mentor-profile-editor";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { safeReturnPath } from "@/lib/return-path";

/**
 * Mentoring in My profile (H61, H62): one publication switch for the mentor and
 * help desk profiles, the areas, challenge alerts and categories, and when the
 * mentor plans to be at the venue (each interval saves as it is added).
 */
export function MentoringSection({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const own = useOwnHelperProfile();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const published = own.data?.published;
  const previous = useRef(published);
  useEffect(() => {
    const justPublished = previous.current === false && published === true;
    previous.current = published;
    if (justPublished && next) router.replace(safeReturnPath(next));
  }, [published, next, router]);
  return (
    <MentorProfileEditor
      saveBar
      onDirtyChange={onDirtyChange}
      extra={
        own.data?.eligible ? <AvailabilityEditor profile={own.data} onSaved={own.mutate} /> : null
      }
    />
  );
}
