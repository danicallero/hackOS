"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { AvailabilityEditor } from "@/components/help-desk/availability-editor";
import { MentorProfileEditor } from "@/components/profile/mentor-profile-editor";
import { saveAvailability, useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { safeReturnPath } from "@/lib/return-path";

/** H61, H62: each availability interval saves as it is added. */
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
        own.data?.eligible ? (
          <AvailabilityEditor
            profile={own.data}
            onSave={async (intervals) => own.mutate(await saveAvailability(intervals))}
          />
        ) : null
      }
    />
  );
}
