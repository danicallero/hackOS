"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { useSearchParams } from "next/navigation";
import { CountChip } from "@/components/common/count-chip";
import { Button } from "@/components/ui/button";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { useLocale } from "@/lib/i18n";
import { MessagesTab } from "./inbox-tabs";

/** H50: Home already has a view row, so "unread" is a filter. */
export default function InboxPage() {
  const { t } = useLocale();
  const unreadOnly = useSearchParams().get("view") === "unread";
  const unread = useUnreadCount();
  return (
    <div className="space-y-4">
      <Button
        type="button"
        variant="outline"
        aria-pressed={unreadOnly}
        onClick={() =>
          window.history.replaceState(null, "", unreadOnly ? "/inbox" : "/inbox?view=unread")
        }
      >
        <EnvelopeSimpleIcon aria-hidden="true" weight={unreadOnly ? "fill" : "regular"} />
        {t("inboxUnreadOnly")}
        {unread > 0 && <CountChip>{unread}</CountChip>}
      </Button>
      <MessagesTab unreadOnly={unreadOnly} />
    </div>
  );
}
