"use client";

import { useState } from "react";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import { useUrlTab } from "@/lib/url-tab";
import { MessagesTab, PreferencesTab } from "./inbox-tabs";

export default function InboxPage() {
  const { t } = useLocale();
  const { tab, setTab } = useUrlTab({
    values: ["messages", "preferences"] as const,
    defaultValue: "messages",
  });
  const [unreadOnly, setUnreadOnly] = useState(false);
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <UnderlineNav
          label={t("inbox")}
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "messages", label: t("messages") },
            { value: "preferences", label: t("preferences") },
          ]}
        />
        {tab === "messages" && (
          <div className="flex items-center gap-2">
            <Switch id="unread-only" checked={unreadOnly} onCheckedChange={setUnreadOnly} />
            <Label htmlFor="unread-only" className="font-normal">
              {t("unreadOnly")}
            </Label>
          </div>
        )}
      </div>
      <TabsContent value="messages" className="pt-6">
        <MessagesTab unreadOnly={unreadOnly} />
      </TabsContent>
      <TabsContent value="preferences" className="pt-6">
        <PreferencesTab />
      </TabsContent>
    </Tabs>
  );
}
