"use client";

import type { ReactNode } from "react";
import { PageSection } from "@/components/common/page-section";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { DataPhase } from "./model";

/** H27: each topic is a link target (`#meals`). */
export const PHASE_TOPICS = {
  before: [],
  during: [
    { value: "people", label: "topicPeople" },
    { value: "meals", label: "meals" },
    { value: "activities", label: "topicActivities" },
    { value: "projects", label: "topicProjects" },
  ],
  after: [
    { value: "participation", label: "topicPeople" },
    { value: "activities", label: "onboardingStepRsvp" },
    { value: "team", label: "topicTeam" },
  ],
} as const satisfies Record<DataPhase, readonly { value: string; label: MessageKey }[]>;

/** docs/design/ui-standard.md T5: anchored sections, never a second level of tabs. */
export function TopicSections({
  phase,
  topics,
}: {
  phase: DataPhase;
  topics: Record<string, ReactNode>;
}) {
  const { t } = useLocale();
  return (
    <div className="space-y-(--page-section-gap)">
      {PHASE_TOPICS[phase].map((topic) => (
        <PageSection key={topic.value} anchor={topic.value} title={t(topic.label)}>
          {topics[topic.value]}
        </PageSection>
      ))}
    </div>
  );
}
