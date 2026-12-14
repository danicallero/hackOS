"use client";

import type { Language } from "@hackos/shared/locale";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { SponsorReference, SponsorSlot } from "@/lib/sponsor-slots";
import { cn } from "@/lib/utils";
import { CalendarDay, hoursInUse } from "./calendar-day";
import { calendarDays, calendarLanes } from "./calendar-model";
import { scheduleTimeOfDay } from "./schedule-model";

export function hourRange(
  item: { startsAt: string; endsAt: string },
  language: Language,
  timeZone?: string,
) {
  return `${scheduleTimeOfDay(item.startsAt, language, timeZone)}–${scheduleTimeOfDay(item.endsAt, language, timeZone)}`;
}

type Entry = SponsorSlot | SponsorReference;

const isSlot = (entry: Entry): entry is SponsorSlot => "claimedBy" in entry;

/** H68: every hour for companies on the day's agenda; a free one is booked from its block. */
export function SponsorHours({
  slots,
  references,
  enterpriseId,
  canBook,
  busy,
  onBook,
  onEdit,
}: {
  slots: SponsorSlot[];
  references: SponsorReference[];
  enterpriseId: number;
  canBook: boolean;
  busy: boolean;
  onBook: (slot: SponsorSlot) => void;
  onEdit: (slot: SponsorSlot) => void;
}) {
  const zone = useEventTimeZone();
  const days = calendarDays(slots, [], "", zone);
  const onSlotDays = references.filter((reference) =>
    calendarDays([reference], [], "", zone).every((day) => days.includes(day)),
  );
  const rows = calendarLanes<Entry>([...slots, ...onSlotDays], days, zone);

  return (
    <div className="space-y-6">
      {days.map((day, row) => (
        <CalendarDay
          key={day}
          day={day}
          hours={hoursInUse(rows[row])}
          pieces={rows[row]}
          laneRem={7}
          renderPiece={({ item, start, end }, style) => (
            <HourBlock
              key={item.id}
              entry={item}
              mine={isSlot(item) && item.claimedBy?.id === enterpriseId}
              canBook={canBook}
              busy={busy}
              short={end - start < 60}
              style={style}
              onBook={onBook}
              onEdit={onEdit}
            />
          )}
        />
      ))}
    </div>
  );
}

function HourBlock({
  entry,
  mine,
  canBook,
  busy,
  short,
  style,
  onBook,
  onEdit,
}: {
  entry: Entry;
  mine: boolean;
  canBook: boolean;
  busy: boolean;
  /** Under an hour there is room for one line only. */
  short: boolean;
  style: React.CSSProperties;
  onBook: (slot: SponsorSlot) => void;
  onEdit: (slot: SponsorSlot) => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const slot = isSlot(entry) ? entry : null;
  const free = slot !== null && !slot.claimedBy;
  const bookable = free && canBook;
  const time = hourRange(entry, language, zone);
  const place = entry.location ?? (free || mine ? t("sponsorRoomPending") : null);

  let name: string;
  if (!isSlot(entry)) name = resolveScheduleText(entry, language).title;
  else if (bookable) name = t("sponsorBook");
  else if (free) name = t("slotFree");
  else if (!mine) name = `${t("slotTaken")}, ${entry.claimedBy?.name}`;
  else if (entry.content?.activityId) name = resolveScheduleText(entry.content, language).title;
  else name = t("sponsorTalkUntitled");

  const label = [time, mine && t("sponsorMine"), name, place].filter(Boolean).join(", ");
  const className = cn(
    "absolute overflow-hidden rounded px-2 py-1 text-left text-xs leading-tight",
    short ? "flex items-center gap-2 whitespace-nowrap" : "flex flex-col justify-start",
    !slot && "border bg-muted text-muted-foreground",
    slot && !free && !mine && "bg-border text-muted-foreground",
    free && "border-2 border-dashed border-chart-1 bg-background",
    mine && "bg-chart-1 text-background",
    (bookable || mine) &&
      "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
    bookable && "hover:border-solid hover:bg-accent",
  );
  const body = (
    <>
      <span className="font-medium tabular-nums">{time}</span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1 text-sm",
          (bookable || mine) && "font-semibold",
        )}
      >
        {bookable && <PlusIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />}
        <span className={cn("wrap-anywhere", short ? "truncate" : "line-clamp-2")}>{name}</span>
      </span>
      {place && <span className="truncate">{place}</span>}
    </>
  );

  if (slot && (bookable || mine))
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={busy}
        className={className}
        style={style}
        onClick={() => (mine ? onEdit(slot) : onBook(slot))}
      >
        {body}
      </button>
    );
  return (
    <div role="img" aria-label={label} title={label} className={className} style={style}>
      {body}
    </div>
  );
}
