"use client";

import type { ReactNode } from "react";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { DataPhase } from "./model";

/** H27: one question on screen at a time instead of one long report. */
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
    { value: "activities", label: "topicMealsActivities" },
    { value: "team", label: "topicTeam" },
  ],
} as const satisfies Record<DataPhase, readonly { value: string; label: MessageKey }[]>;

/** The phase's topics as the toolbar scope: a page has one level of tabs (docs/ui-standard.md §3). */
export function TopicSwitch({
  phase,
  value,
  onChange,
}: {
  phase: DataPhase;
  value: string;
  onChange: (topic: string) => void;
}) {
  const { t } = useLocale();
  const topics = PHASE_TOPICS[phase];
  if (topics.length === 0) return null;
  return (
    <Tabs value={value} onValueChange={onChange}>
      <SegmentedControl aria-label={t("statisticsTopics")}>
        {topics.map((topic) => (
          <TabsTrigger key={topic.value} value={topic.value}>
            {t(topic.label)}
          </TabsTrigger>
        ))}
      </SegmentedControl>
    </Tabs>
  );
}

export function TopicContent({
  active,
  topics,
}: {
  active: string;
  topics: Record<string, ReactNode>;
}) {
  return <div className="space-y-4">{topics[active]}</div>;
}
