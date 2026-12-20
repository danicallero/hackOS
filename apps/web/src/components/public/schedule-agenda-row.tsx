"use client";

import { type ActivityKind, activityKindLabelKey } from "@hackos/shared/activity-kinds";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { FlagIcon } from "@phosphor-icons/react/dist/csr/Flag";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { GameControllerIcon } from "@phosphor-icons/react/dist/csr/GameController";
import { MicrophoneStageIcon } from "@phosphor-icons/react/dist/csr/MicrophoneStage";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { WrenchIcon } from "@phosphor-icons/react/dist/csr/Wrench";
import Link from "next/link";
import { PlainButton } from "@/components/common/plain-button";
import { ScheduleLinks } from "@/components/public/schedule-links";
import { useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<ActivityKind, PhosphorIcon> = {
  activity: CalendarDotsIcon,
  meal: ForkKnifeIcon,
  games: GameControllerIcon,
  workshop: WrenchIcon,
  talk: MicrophoneStageIcon,
  ceremony: TrophyIcon,
  deadline: FlagIcon,
  other: CalendarDotsIcon,
};

/** H47: one agenda entry on a narrow screen: clock, category timeline and card, as on mobile. */
export function ScheduleAgendaRow({
  item,
  kind,
  start,
  end,
  live,
  past,
  first,
  last,
  badge,
  onOpen,
  href,
}: {
  item: PublicScheduleItem;
  kind: ActivityKind;
  start: string;
  end: string;
  live: boolean;
  past: boolean;
  first: boolean;
  last: boolean;
  badge?: React.ReactNode;
} & (
  | { onOpen: () => void; href?: undefined }
  /** Outside the program, the row opens the activity there. */
  | { href: string; onOpen?: undefined }
)) {
  const { t } = useLocale();
  const Icon = KIND_ICON[kind];
  const color = `var(--schedule-${kind})`;
  const cardClassName =
    "button-interaction block w-full min-w-0 rounded-surface bg-muted/60 px-4 py-3 text-left";
  const card = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "block text-sm font-semibold wrap-anywhere",
            past && "text-muted-foreground",
          )}
        >
          {item.title}
        </span>
        {badge}
      </span>
      <span className="mt-0.5 block text-xs text-muted-foreground">
        {[t(activityKindLabelKey(kind)), item.location].filter(Boolean).join(", ")}
      </span>
      <ScheduleLinks item={item} maxSpeakers={5} className="mt-2" />
    </>
  );
  return (
    <div className="grid grid-cols-[3rem_1.75rem_minmax(0,1fr)] gap-2 px-3">
      <time dateTime={item.startsAt} className="pt-3 text-right tabular-nums">
        <span
          className={cn(
            "block text-xs font-semibold",
            live ? "text-primary" : past && "text-muted-foreground",
          )}
        >
          {start}
        </span>
        <span className="block text-xs text-muted-foreground">{end}</span>
      </time>
      <span aria-hidden="true" className="relative flex justify-center">
        <span
          className={cn(
            "absolute w-px bg-border",
            first ? "top-5" : "top-0",
            last ? "h-5" : "bottom-0",
            first && last && "hidden",
          )}
        />
        <span
          className={cn(
            "relative mt-2 flex size-7 items-center justify-center rounded-full bg-muted/60",
            past && "opacity-50",
          )}
          style={{ color }}
        >
          <Icon weight="fill" className="size-4" />
        </span>
      </span>
      <div className="min-w-0 py-1">
        {href ? (
          <Link href={href} className={cardClassName}>
            {card}
          </Link>
        ) : (
          <PlainButton type="button" onClick={onOpen} className={cardClassName}>
            {card}
          </PlainButton>
        )}
      </div>
    </div>
  );
}
