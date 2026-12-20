"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef } from "react";
import { IconButton } from "@/components/common/icon-button";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { MessagesTab } from "./inbox-tabs";

/** H50: All/Unread filters the inbox in place; settings sit behind the gear (H51). */
export default function InboxPage() {
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const unread = useUnreadCount();
  const unreadOnly = searchParams.get("view") === "unread";
  const value = unreadOnly ? "unread" : "all";
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;

  // R003: skip router.replace when the target already matches the current URL.
  const setFilter = useCallback(
    (next: string) => {
      const current = paramsRef.current;
      const targetUnread = next === "unread";
      if ((current.get("view") === "unread") === targetUnread) return;
      const params = new URLSearchParams(current.toString());
      if (targetUnread) params.set("view", "unread");
      else params.delete("view");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={value} onValueChange={setFilter}>
          <SegmentedControl aria-label={t("inbox")}>
            <TabsTrigger value="all">{t("inboxViewAll")}</TabsTrigger>
            <TabsTrigger value="unread">
              {t("inboxViewUnread")}
              {unread > 0 && (
                <span className="text-muted-foreground ms-1.5 text-xs tabular-nums">{unread}</span>
              )}
            </TabsTrigger>
          </SegmentedControl>
        </Tabs>
        <IconButton asChild label={t("notificationSettings")} variant="ghost">
          <Link href="/inbox/preferences">
            <GearSixIcon aria-hidden="true" />
          </Link>
        </IconButton>
      </div>
      <MessagesTab unreadOnly={unreadOnly} />
    </div>
  );
}
