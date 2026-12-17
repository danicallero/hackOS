"use client";

import { type ReactNode, useState } from "react";
import { TabBar } from "@/components/common/tab-bar";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";

export interface Topic {
  value: string;
  label: string;
  content: ReactNode;
}

/** H27: one question on screen at a time instead of one long report. */
export function TopicTabs({ label, topics }: { label: string; topics: Topic[] }) {
  const [active, setActive] = useState(topics[0]?.value ?? "");
  return (
    <Tabs value={active} onValueChange={setActive} className="gap-4">
      <TabBar width="content" aria-label={label}>
        {topics.map((topic) => (
          <TabsTrigger key={topic.value} value={topic.value}>
            {topic.label}
          </TabsTrigger>
        ))}
      </TabBar>
      {topics.map((topic) => (
        <TabsContent key={topic.value} value={topic.value} className="space-y-4">
          {topic.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
