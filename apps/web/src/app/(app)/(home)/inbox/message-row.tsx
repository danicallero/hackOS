"use client";

import { notificationDestination } from "@hackos/shared/notification-destinations";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { EnvelopeSimpleOpenIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimpleOpen";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { useState } from "react";
import { Dot } from "@/components/common/dot";
import { PlainButton } from "@/components/common/plain-button";
import { RowActions } from "@/components/common/row-actions";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { InboxItem } from "@/lib/notifications";
import { cn } from "@/lib/utils";

const TARGET = "row-target flex min-w-0 flex-1 items-start gap-3 py-3 text-left";
const CARET = "mt-1 size-4 shrink-0 text-muted-foreground";

/** H50: one press opens what the message is about, or the rest of a message that is read here. */
export function MessageRow({
  item,
  subject,
  body,
  onRead,
  onUnread,
  onDelete,
}: {
  item: InboxItem;
  subject: string;
  body: string | null;
  onRead: () => void;
  onUnread: () => void;
  onDelete: () => void;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const href = notificationDestination(item).web;
  const unread = !item.read_at;
  const Caret = href ? CaretRightIcon : open ? CaretUpIcon : CaretDownIcon;

  const content = (
    <>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <h2
            className={cn(
              "min-w-0 wrap-break-word",
              unread ? "type-subheading pe-4" : "type-row-title",
            )}
          >
            {subject}
            {/* It takes no width of its own, so it never wraps away from the last word. */}
            {unread && <Dot className="ms-2 -me-4 inline-block size-2 align-middle" />}
          </h2>
          <time dateTime={item.created_at} className="shrink-0 type-meta tabular-nums">
            {formatEventDate(item.created_at, language, "dateTime")}
          </time>
        </div>
        {body && !open && (
          <p
            className={cn(
              "text-muted-foreground text-sm",
              // The page it opens does not repeat the message, so it is never cut.
              href ? "whitespace-pre-line wrap-break-word" : "line-clamp-2",
            )}
          >
            {body}
          </p>
        )}
      </div>
      <Caret className={CARET} aria-hidden="true" />
    </>
  );

  return (
    <li>
      <div className="list-row flex items-start gap-3">
        {href ? (
          <Link href={href} onClick={() => unread && onRead()} className={TARGET}>
            {content}
          </Link>
        ) : (
          <PlainButton
            type="button"
            onClick={() => {
              setOpen(!open);
              if (unread) onRead();
            }}
            aria-expanded={open}
            aria-controls={`message-${item.id}`}
            className={TARGET}
          >
            {content}
          </PlainButton>
        )}
        <div className="pt-2.5">
          <RowActions
            menuOnly
            menuLabel={t("rowActionsAria", { name: subject })}
            actions={[
              unread
                ? {
                    id: "read",
                    label: t("toastMarkRead"),
                    icon: <EnvelopeSimpleOpenIcon aria-hidden="true" />,
                    onSelect: onRead,
                  }
                : {
                    id: "unread",
                    label: t("markUnread"),
                    icon: <EnvelopeSimpleIcon aria-hidden="true" />,
                    onSelect: onUnread,
                  },
              {
                id: "delete",
                label: t("toastDeleteMessage"),
                icon: <TrashIcon aria-hidden="true" />,
                destructive: true,
                onSelect: onDelete,
              },
            ]}
          />
        </div>
      </div>
      {open && (
        <div id={`message-${item.id}`} className="px-(--row-inset) pb-4">
          {body && <p className="whitespace-pre-line wrap-break-word text-sm">{body}</p>}
        </div>
      )}
    </li>
  );
}
