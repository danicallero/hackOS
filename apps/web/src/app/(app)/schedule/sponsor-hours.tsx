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

/** What an hour's block says to whoever is looking, and what pressing it does. */
export interface HourLook {
  /** `free` to take, `closed` when free but out of reach, `filled` by a company of interest, or somebody else's. */
  state: "free" | "closed" | "filled" | "other";
  name: string;
  detail?: string;
  /** Read out with the block, where only its colour says it. */
  note?: string;
  /** A free hour offered as something to add. */
  add?: boolean;
  onPress?: () => void;
}

/** H68: every hour for companies on the day's agenda, pressed to act on it. */
export function SponsorHours({
  slots,
  references,
  busy,
  look,
}: {
  slots: SponsorSlot[];
  references: SponsorReference[];
  busy: boolean;
  look: (slot: SponsorSlot) => HourLook;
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
              look={isSlot(item) ? look(item) : null}
              busy={busy}
              short={end - start < 60}
              style={style}
            />
          )}
        />
      ))}
    </div>
  );
}

function HourBlock({
  entry,
  look,
  busy,
  short,
  style,
}: {
  entry: Entry;
  /** Null for an item shown only as context. */
  look: HourLook | null;
  busy: boolean;
  /** Under an hour there is room for one line only. */
  short: boolean;
  style: React.CSSProperties;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const time = hourRange(entry, language, zone);
  const place = entry.location ?? (look ? t("sponsorRoomPending") : null);
  const name = look ? look.name : resolveScheduleText(entry as SponsorReference, language).title;
  const label = [time, look?.note, name, look?.detail, place].filter(Boolean).join(", ");
  const className = cn(
    "absolute overflow-hidden rounded px-2 py-1 text-left text-xs leading-tight",
    short ? "flex items-center gap-2 whitespace-nowrap" : "flex flex-col justify-start",
    !look && "border bg-muted text-muted-foreground",
    look?.state === "other" && "bg-border text-muted-foreground",
    look?.state === "free" && "border-2 border-dashed border-chart-1 bg-background",
    look?.state === "closed" && "border bg-background text-muted-foreground",
    look?.state === "filled" && "bg-chart-1 text-background",
    look?.onPress &&
      "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
    look?.onPress && look.state === "free" && "hover:border-solid hover:bg-accent",
  );
  const body = (
    <>
      <span className={cn("font-medium tabular-nums", look?.detail && "truncate")}>
        {look?.detail && place ? `${time}, ${place}` : time}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1 text-sm",
          (look?.onPress || look?.state === "filled") && "font-semibold",
        )}
      >
        {look?.add && <PlusIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />}
        <span
          className={cn(
            "wrap-anywhere",
            short ? "truncate" : look?.detail ? "line-clamp-1" : "line-clamp-2",
          )}
        >
          {name}
        </span>
      </span>
      {look?.detail && <span className="truncate">{look.detail}</span>}
      {place && !look?.detail && <span className="truncate">{place}</span>}
    </>
  );

  if (look?.onPress)
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={busy}
        className={className}
        style={style}
        onClick={look.onPress}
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
