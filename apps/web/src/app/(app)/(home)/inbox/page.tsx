"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconButton } from "@/components/common/icon-button";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { MessagesTab } from "./inbox-tabs";

/** H50: the inbox's two saved subsets are views; its settings sit behind the gear (H51). */
export default function InboxPage() {
  const { t } = useLocale();
  const unreadOnly = useSearchParams().get("view") === "unread";
  const unread = useUnreadCount();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <UnderlineNav
          label={t("inbox")}
          items={[
            { href: "/inbox", label: t("inboxViewAll"), current: !unreadOnly },
            {
              href: "/inbox?view=unread",
              label: t("inboxViewUnread"),
              current: unreadOnly,
              count: unread,
            },
          ]}
        />
        <IconButton asChild label={t("notificationSettings")} variant="ghost" className="-me-2.5">
          <Link href="/inbox/preferences">
            <GearSixIcon aria-hidden="true" />
          </Link>
        </IconButton>
      </div>
      <MessagesTab unreadOnly={unreadOnly} />
    </div>
  );
}
