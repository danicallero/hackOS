"use client";

import type { Language } from "@hackos/shared/locale";
import { resolveLocation, resolveScheduleText } from "@hackos/shared/localized-text";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { PlainButton } from "@/components/common/plain-button";
import { TimeGrid, timeAxis, timeWindows } from "@/components/common/time-grid";
import { dayInstant } from "@/components/help-desk/schedule";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { SponsorReference, SponsorSlot } from "@/lib/sponsor-slots";
import { cn } from "@/lib/utils";
import { calendarDays, calendarLanes, clusterWidths } from "./calendar-model";
import { scheduleDayLabel, scheduleTimeOfDay } from "./schedule-model";

/** An hour fits a block's three lines. */
const HOUR_PX = 72;

export function hourRange(
  item: { startsAt: string; endsAt: string },
  language: Language,
  timeZone?: string,
) {
  return `${scheduleTimeOfDay(item.startsAt, language, timeZone)}–${scheduleTimeOfDay(item.endsAt, language, timeZone)}`;
}

type Entry = SponsorSlot | SponsorReference;

const isSlot = (entry: Entry): entry is SponsorSlot => "claimedBy" in entry;

export interface HourLook {
  state: "free" | "closed" | "filled" | "other";
  name: string;
  detail?: string;
  /** Read out with the block, where only its colour says it. */
  note?: string;
  add?: boolean;
  action?: string;
  onPress?: () => void;
}

/** H68 */
export function SponsorHours({
  slots,
  references,
  busy,
  look,
  companyKey,
}: {
  slots: SponsorSlot[];
  references: SponsorReference[];
  busy: boolean;
  look: (slot: SponsorSlot) => HourLook;
  /** Keys the initial scroll so it runs once per company, not on every refetch. */
  companyKey?: string;
}) {
  const zone = useEventTimeZone();
  const days = calendarDays(slots, [], "", zone);
  const onSlotDays = references.filter((reference) =>
    calendarDays([reference], [], "", zone).every((day) => days.includes(day)),
  );
  const rows = calendarLanes<Entry>([...slots, ...onSlotDays], days, zone);

  const { language } = useLocale();
  // T7
  const axis = timeAxis(timeWindows(rows.flat(), { pad: 0, minGap: 120 }), HOUR_PX);

  const opensAt = openingMinute(rows, look);

  return (
    <TimeGrid
      scrollKey={companyKey}
      scrollTo={companyKey === undefined ? undefined : opensAt}
      resources={days.map((day) => ({
        key: day,
        label: scheduleDayLabel(dayInstant(day, zone), language, zone),
      }))}
      axis={axis}
      resourceProps={() => ({ "data-calendar-track": "" })}
      renderResource={(_, row) => {
        const widths = clusterWidths(rows[row]);
        return rows[row].map(({ item, start, end, lane }) => {
          const width = widths.get(item.id) ?? 1;
          const { top, height } = axis.place(start, end) as { top: number; height: number };
          return (
            <HourBlock
              key={item.id}
              entry={item}
              look={isSlot(item) ? look(item) : null}
              busy={busy}
              lines={linesFor(end - start)}
              style={{
                top,
                height: height - 2,
                left: `calc(${(lane / width) * 100}% + 2px)`,
                width: `calc(${100 / width}% - 4px)`,
              }}
            />
          );
        });
      }}
    />
  );
}

export function openingMinute(
  rows: { item: Entry; start: number }[][],
  look: (slot: SponsorSlot) => HourLook,
): number | undefined {
  const starts = (state: HourLook["state"]) =>
    rows.flatMap((row) =>
      row
        .filter(({ item }) => isSlot(item) && look(item).state === state)
        .map(({ start }) => start),
    );
  const [first] = [...starts("filled"), ...starts("free")];
  return first === undefined ? undefined : Math.max(0, first - 60);
}

function linesFor(minutes: number): 1 | 2 | 3 {
  if (minutes >= 60) return 3;
  return minutes >= 40 ? 2 : 1;
}

/** Fills are opaque so the hour lines never cross a block. */
const LOOKS = {
  free: "border-2 border-dashed border-chart-1 bg-background text-foreground",
  closed: "border border-dashed border-muted-foreground/60 bg-background text-muted-foreground",
  filled: "bg-chart-1 text-background",
  other: "bg-[color-mix(in_oklab,var(--foreground)_12%,var(--background))] text-foreground",
  reference: "bg-background text-muted-foreground",
} as const;

function HourBlock({
  entry,
  look,
  busy,
  lines,
  style,
}: {
  entry: Entry;
  /** Null for an item shown only as context. */
  look: HourLook | null;
  busy: boolean;
  lines: 1 | 2 | 3;
  style: React.CSSProperties;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const time = hourRange(entry, language, zone);
  const place = resolveLocation(entry, language) ?? (look ? t("sponsorRoomPending") : null);
  const name = look ? look.name : resolveScheduleText(entry as SponsorReference, language).title;
  const detail = look?.detail;
  const label = [time, look?.action, look?.note, name, detail, place].filter(Boolean).join(", ");
  const className = cn(
    "absolute flex overflow-hidden rounded-control px-2 text-left text-xs leading-tight",
    lines === 1 ? "items-center gap-2 py-0.5" : "flex-col justify-start gap-0.5 py-1.5",
    LOOKS[look?.state ?? "reference"],
    look?.onPress &&
      "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
    look?.onPress && look.state === "free" && "hover:border-solid hover:bg-accent",
  );
  const body = (
    <>
      <span className={cn("tabular-nums", lines === 1 ? "shrink-0" : "truncate")}>
        {place ? `${time}, ${place}` : time}
      </span>
      <span className="flex min-w-0 items-baseline gap-2">
        <span
          className={cn(
            "flex min-w-0 max-w-full shrink-0 items-center gap-1 text-sm",
            look && look.state !== "closed" && "font-semibold",
          )}
        >
          {look?.add && <PlusIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />}
          <span
            className={cn("wrap-anywhere", lines === 3 && !detail ? "line-clamp-2" : "truncate")}
          >
            {name}
          </span>
        </span>
        {detail && lines < 3 && <span className="min-w-0 flex-1 truncate">{detail}</span>}
        {look?.action && (
          <span className="ml-auto flex shrink-0 items-center gap-0.5 font-semibold">
            <PlusIcon aria-hidden="true" weight="bold" className="size-3" />
            {look.action}
          </span>
        )}
      </span>
      {detail && lines === 3 && <span className="line-clamp-2 wrap-anywhere">{detail}</span>}
    </>
  );

  if (look?.onPress)
    return (
      <PlainButton
        type="button"
        aria-label={label}
        title={label}
        disabled={busy}
        className={className}
        style={style}
        onClick={look.onPress}
      >
        {body}
      </PlainButton>
    );
  return (
    <div role="img" aria-label={label} title={label} className={className} style={style}>
      {body}
    </div>
  );
}
