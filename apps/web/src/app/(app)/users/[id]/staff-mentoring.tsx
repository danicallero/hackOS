"use client";

import type { Ref } from "react";
import { AvailabilityEditor } from "@/components/help-desk/availability-editor";
import {
  MentorProfileEditor,
  type MentorProfileHandle,
} from "@/components/profile/mentor-profile-editor";
import { saveAvailability, useHelperProfileOf } from "@/hooks/use-own-helper-profile";
import { useLocale } from "@/lib/i18n";

/** Staff can change and unpublish but never publish: publishing stays the person's own consent. */
export function StaffMentoring({
  userId,
  controller,
  onDirtyChange,
}: {
  userId: number;
  controller: Ref<MentorProfileHandle>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const helper = useHelperProfileOf(userId);
  if (!helper.data?.eligible) return null;
  return (
    <section
      aria-labelledby="staff-mentoring"
      className="max-w-4xl space-y-4 border-t pt-(--space-within-section)"
    >
      <h2 id="staff-mentoring" className="type-section-title">
        {t("profileMentoringTitle")}
      </h2>
      <MentorProfileEditor
        subjectId={userId}
        controller={controller}
        onDirtyChange={onDirtyChange}
        extra={
          <AvailabilityEditor
            profile={helper.data}
            onSave={async (intervals) => helper.mutate(await saveAvailability(intervals, userId))}
          />
        }
      />
    </section>
  );
}
