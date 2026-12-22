"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { MessagesTab } from "./inbox-tabs";

/** H50: Home already has a view row, so "unread" is a filter; settings sit behind the gear (H51). */
export default function InboxPage() {
  const { t } = useLocale();
  const unreadOnly = useSearchParams().get("view") === "unread";
  const unread = useUnreadCount();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant={unreadOnly ? "secondary" : "outline"}
          aria-pressed={unreadOnly}
          onClick={() =>
            window.history.replaceState(null, "", unreadOnly ? "/inbox" : "/inbox?view=unread")
          }
        >
          <EnvelopeSimpleIcon aria-hidden="true" weight={unreadOnly ? "fill" : "regular"} />
          {t("inboxUnreadOnly")}
          {unread > 0 && <CountChip>{unread}</CountChip>}
        </Button>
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
