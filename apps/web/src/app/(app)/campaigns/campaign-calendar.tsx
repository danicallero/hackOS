"use client";

import {
  type DragEndEvent,
  type DragStartEvent,
  pointerWithin,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core";
import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { eventToday } from "@/components/common/calendar";
import { ContextualError } from "@/components/common/contextual-error";
import { LIFTED, SortableOverlay } from "@/components/common/drag-handle";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { FilterMenu } from "@/components/common/filter-menu";
import { PageSection, RowList } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
import { RangePager } from "@/components/common/range-pager";
import { SectionRecords } from "@/components/common/section-records";
import { SortableArea } from "@/components/common/sortable-area";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { HoverHint } from "@/components/ui/tooltip";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveryState } from "@/lib/campaign-delivery-copy";
import {
  canPlan,
  datedKey,
  dayOf,
  gridRange,
  type OutgoingKind,
  outgoingApi,
  UNDATED_PAGE_SIZE,
  undatedKey,
} from "@/lib/campaign-outgoing";
import { formatEventClock, formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { type Translate, useLocale } from "@/lib/i18n";
import { addDays, addMonths, dayToUtc, monthWeeks, weekdayNames } from "@/lib/typed-date";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import { channelIcon, channelName, kindFilter } from "./channel";
import { OutgoingRow, outgoingHref } from "./outgoing-row";
import { usePlan } from "./use-plan";

const NO_DAY = "no-day";
/** A week with a busy day still leaves the rest of the month on the screen. */
const SHOWN_A_DAY = 3;

const longDay = (day: string, language: Language) =>
  formatEventDate(dayToUtc(day), language, "dateLong", "UTC");

/** The month is above, and people plan by the day of the week. */
const weekdayAndDay = (day: string, language: Language) => {
  const text = formatEventDate(dayToUtc(day), language, "weekdayDayMonthLong", "UTC");
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
};

/** Something went wrong with it, so it is told before its time and never folded away. */
const needsAttention = (item: CampaignOutgoing) =>
  ["danger", "warning"].includes(deliveryState(item).tone);

/** A scheduled one is moved from its page, which confirms again who gets it. */
const isMovable = (item: CampaignOutgoing, canWrite: boolean) => canWrite && canPlan(item);

/**
 * The month this week ends in. In the last days of a month its grid still has today, and what comes
 * next instead of four weeks that are over.
 */
const openingMonth = (today: string) => {
  const weekday = (dayToUtc(today).getUTCDay() + 6) % 7;
  return `${addDays(today, 6 - weekday).slice(0, 7)}-01`;
};

/** #1420: everything that goes out of the edition by day, and what still has no day. */
export function CampaignCalendar({
  canWrite,
  onCreate,
}: {
  canWrite: boolean;
  onCreate: (day: string) => void;
}) {
  const { t, language } = useLocale();
  const timeZone = useEventTimeZone();
  const today = eventToday();
  const [month, setMonth] = useState(() => openingMonth(today));
  const [kind, setKind] = useState<OutgoingKind>("all");
  const [offset, setOffset] = useState(0);
  const [lifted, setLifted] = useState<CampaignOutgoing | null>(null);
  const range = useMemo(() => gridRange(month, timeZone), [month, timeZone]);
  const dated = usePagedResource(datedKey(range, kind), (signal) =>
    outgoingApi.dated(range, kind, signal),
  );
  const undated = usePagedResource(undatedKey(kind, offset), (signal) =>
    outgoingApi.undated(kind, offset, signal),
  );
  const { moved, plan } = usePlan(() => Promise.all([dated.reload(), undated.reload()]));

  const dayNow = (item: CampaignOutgoing) => {
    const move = moved.get(item.id);
    if (move) return move.day;
    return item.outAt ? dayOf(item.outAt, timeZone) : item.plannedOn;
  };
  const byDay = new Map<string, CampaignOutgoing[]>();
  const waiting: CampaignOutgoing[] = [];
  const seen = new Set<number>();
  const read = [...(dated.data ?? []), ...(undated.data?.items ?? [])];
  // What was just dropped goes first, so a full day does not fold it away.
  for (const item of [...[...moved.values()].map((move) => move.item), ...read]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const day = dayNow(item);
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), item]);
    else waiting.push(item);
  }

  function drop({ active, over }: DragEndEvent) {
    setLifted(null);
    const item: CampaignOutgoing | undefined = active.data.current?.item;
    if (!item || !over) return;
    const day = over.id === NO_DAY ? null : String(over.id);
    if (day !== dayNow(item)) void plan(item, day, dayNow(item));
  }

  return (
    <SortableArea
      collisionDetection={pointerWithin}
      onDragStart={({ active }: DragStartEvent) => setLifted(active.data.current?.item ?? null)}
      onDragEnd={drop}
      onDragCancel={() => setLifted(null)}
    >
      <div className="space-y-(--page-section-gap)">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <IconButton
              variant="outline"
              label={t("previousMonth")}
              onClick={() => setMonth((current) => addMonths(current, -1))}
            >
              <CaretLeftIcon aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="outline"
              label={t("nextMonth")}
              onClick={() => setMonth((current) => addMonths(current, 1))}
            >
              <CaretRightIcon aria-hidden="true" />
            </IconButton>
          </div>
          <h2 aria-live="polite" className="type-section-title first-letter:uppercase">
            {formatEventDate(dayToUtc(month), language, "monthYearLong", "UTC")}
          </h2>
          {month !== openingMonth(today) && (
            <Button variant="ghost" onClick={() => setMonth(openingMonth(today))}>
              {t("today")}
            </Button>
          )}
          <div className="ml-auto">
            <FilterMenu
              filters={[
                kindFilter(t, kind, (next) => {
                  setKind(next);
                  setOffset(0);
                }),
              ]}
            />
          </div>
        </div>
        {dated.error !== null && (
          <ContextualError
            message={apiErrorText(dated.error, t, t("couldNotLoadCampaignDeliveries"))}
            error={dated.error}
            onRetry={dated.reload}
          />
        )}
        <div className="grid gap-x-(--column-gap) gap-y-(--page-section-gap) xl:grid-cols-[minmax(0,1fr)_16rem] 2xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="@container min-w-0" aria-busy={dated.loading || undefined}>
            <MonthGrid
              month={month}
              today={today}
              byDay={byDay}
              canWrite={canWrite}
              onCreate={onCreate}
            />
            <MonthAgenda byDay={byDay} range={monthWeeks(month)} loading={dated.initialLoading} />
          </div>
          <Undated canWrite={canWrite} total={undated.data?.total ?? 0}>
            <SectionRecords
              query={{
                data: undated.data ? waiting : null,
                error: undated.error,
                refetch: undated.reload,
              }}
              failure={t("couldNotLoadCampaignDeliveries")}
              empty={<EmptyState art="megaphone" title={t("noCampaignUndated")} />}
            >
              {(items) => (
                <RowList>
                  {items.map((item) => (
                    <Movable key={item.id} item={item} canMove={isMovable(item, canWrite)}>
                      <OutgoingRow item={item} />
                    </Movable>
                  ))}
                </RowList>
              )}
            </SectionRecords>
            <RangePager
              offset={offset}
              pageSize={UNDATED_PAGE_SIZE}
              total={undated.data?.total ?? 0}
              onOffsetChange={setOffset}
            />
          </Undated>
        </div>
      </div>
      <SortableOverlay>
        {lifted && (
          <div className={cn("w-44 cursor-grabbing rounded-control bg-popover", LIFTED)}>
            <DayItemBody item={lifted} t={t} language={language} />
          </div>
        )}
      </SortableOverlay>
    </SortableArea>
  );
}

/** Only with a mouse or a pen: a finger scrolls, and the page of the item changes its day too. */
function Movable({
  item,
  canMove,
  children,
}: {
  item: CampaignOutgoing;
  canMove: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `item-${item.id}`,
    data: { item },
    disabled: !canMove,
  });
  const handlers = {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") listeners?.onPointerDown?.(event);
    },
    // The browser's own drag of a link would take over.
    onDragStart: (event: React.DragEvent) => event.preventDefault(),
  };
  return (
    <div
      ref={setNodeRef}
      {...handlers}
      className={cn(canMove && "[&_a]:cursor-grab", isDragging && "opacity-40")}
    >
      {children}
    </div>
  );
}

function MonthGrid({
  month,
  today,
  byDay,
  canWrite,
  onCreate,
}: {
  month: string;
  today: string;
  byDay: Map<string, CampaignOutgoing[]>;
  canWrite: boolean;
  onCreate: (day: string) => void;
}) {
  const { language } = useLocale();
  return (
    <table
      aria-label={formatEventDate(dayToUtc(month), language, "monthYearLong", "UTC")}
      className="w-full table-fixed border-collapse @max-[40rem]:hidden"
    >
      <thead>
        <tr>
          {weekdayNames(language).map(({ long, short }) => (
            <th
              key={long}
              scope="col"
              aria-label={long}
              className="h-control-xs px-2.5 text-left type-meta font-normal first-letter:uppercase"
            >
              {short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {monthWeeks(month).map((week) => (
          <tr key={week[0]} className="border-t">
            {week.map((day) => (
              <DayCell
                key={day}
                day={day}
                isToday={day === today}
                isOutside={day.slice(0, 7) !== month.slice(0, 7)}
                items={byDay.get(day) ?? []}
                canWrite={canWrite}
                onCreate={canWrite && day >= today ? () => onCreate(day) : undefined}
              />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DayCell({
  day,
  isToday,
  isOutside,
  items,
  canWrite,
  onCreate,
}: {
  day: string;
  isToday: boolean;
  isOutside: boolean;
  items: CampaignOutgoing[];
  canWrite: boolean;
  /** Absent on a day that is over. */
  onCreate?: () => void;
}) {
  const { t, language } = useLocale();
  const label = longDay(day, language);
  const [open, setOpen] = useState(false);
  const ordered = [
    ...items.filter(needsAttention),
    ...items.filter((item) => !needsAttention(item)),
  ];
  const folded = ordered.length - SHOWN_A_DAY;
  const { setNodeRef, isOver } = useDroppable({ id: day, data: { label }, disabled: !onCreate });
  return (
    <td
      ref={setNodeRef}
      className={cn(
        "group/day relative h-28 border-l p-1 align-top first:border-l-0",
        isOver && "bg-primary/10 outline-2 outline-dashed outline-primary -outline-offset-2",
      )}
    >
      {onCreate && (
        <PlainButton
          type="button"
          aria-label={t("campaignCreateOn", { date: label })}
          onClick={onCreate}
          className="absolute inset-0 cursor-pointer hover:bg-row-hover focus-inset"
        >
          <PlusIcon
            aria-hidden="true"
            className="absolute top-2 right-2 size-4 text-muted-foreground opacity-0 group-hover/day:opacity-100"
          />
        </PlainButton>
      )}
      <time
        dateTime={day}
        aria-current={isToday ? "date" : undefined}
        className={cn(
          "pointer-events-none relative inline-flex size-6 items-center justify-center rounded-full type-meta tabular-nums",
          isToday
            ? "bg-primary font-semibold text-primary-foreground"
            : !isOutside && "text-foreground",
        )}
      >
        {Number(day.slice(8))}
      </time>
      {items.length > 0 && (
        <ul className="relative mt-1 space-y-1">
          {(open ? ordered : ordered.slice(0, SHOWN_A_DAY)).map((item) => (
            <li key={item.id}>
              <Movable item={item} canMove={isMovable(item, canWrite)}>
                <DayItem item={item} />
              </Movable>
            </li>
          ))}
        </ul>
      )}
      {folded > 0 && (
        <PlainButton
          type="button"
          aria-expanded={open}
          aria-label={`${open ? t("showLess") : t("campaignMoreOnDay", { count: folded })}, ${label}`}
          onClick={() => setOpen(!open)}
          className="relative mt-1 min-h-6 w-full rounded-control px-1.5 text-left type-meta hover:bg-accent focus-outline"
        >
          {open ? t("showLess") : t("campaignMoreOnDay", { count: folded })}
        </PlainButton>
      )}
    </td>
  );
}

function DayItem({ item }: { item: CampaignOutgoing }) {
  const { t, language } = useLocale();
  return (
    <HoverHint text={item.name} whenCut>
      <Link
        href={outgoingHref(item)}
        draggable={false}
        className="block min-w-0 rounded-control hover:bg-accent focus-outline"
      >
        <DayItemBody item={item} t={t} language={language} />
      </Link>
    </HoverHint>
  );
}

/**
 * Its name, and under it only what sets it apart from a draft: its state, or its time once it goes out
 * by itself. A dashed edge says that the day is only a plan.
 */
function DayItemBody({
  item,
  t,
  language,
}: {
  item: CampaignOutgoing;
  t: Translate;
  language: Language;
}) {
  const Channel = channelIcon(item);
  const { tone, label, icon: StateIcon } = deliveryState(item);
  const showsTime = item.outAt !== null && !needsAttention(item);
  return (
    <span
      className={cn(
        "block min-w-0 rounded-control border px-1 py-1 text-xs",
        item.outAt ? "border-transparent bg-muted" : "border-dashed border-muted-foreground/60",
      )}
    >
      <span className="line-clamp-3 font-medium wrap-break-word hyphens-auto">
        <Channel aria-hidden="true" className="mr-1 inline size-3.5 align-text-bottom" />
        <span className="sr-only">{channelName(item, t)}: </span>
        {item.name}
      </span>
      {tone === "neutral" ? (
        <span className="sr-only">{t(label)}</span>
      ) : (
        <StatusBadge
          tone={tone}
          icon={StateIcon && <StateIcon aria-hidden="true" weight="fill" />}
          className="mt-0.5 gap-1 text-xs tabular-nums"
        >
          {showsTime && item.outAt ? (
            <>
              {formatEventClock(item.outAt, language)}
              <span className="sr-only">, {t(label)}</span>
            </>
          ) : (
            t(label)
          )}
        </StatusBadge>
      )}
    </span>
  );
}

/** On a phone, or a tablet with the sidebar open, seven columns leave no room for a name. */
function MonthAgenda({
  byDay,
  range,
  loading,
}: {
  byDay: Map<string, CampaignOutgoing[]>;
  range: string[][];
  loading: boolean;
}) {
  const { t, language } = useLocale();
  const days = range.flat().filter((day) => byDay.has(day));
  if (loading) return null;
  return (
    <div className="space-y-(--page-section-gap) @min-[40rem]:hidden">
      {days.length === 0 && <EmptyLine>{t("noCampaignOutgoing")}</EmptyLine>}
      {days.map((day) => (
        <PageSection key={day} title={weekdayAndDay(day, language)}>
          <RowList>
            {byDay.get(day)?.map((item) => (
              <OutgoingRow
                key={item.id}
                item={item}
                time={item.outAt && formatEventClock(item.outAt, language)}
              />
            ))}
          </RowList>
        </PageSection>
      ))}
    </div>
  );
}

function Undated({
  canWrite,
  total,
  children,
}: {
  canWrite: boolean;
  total: number;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const title = t("campaignUndated");
  const { setNodeRef, isOver } = useDroppable({
    id: NO_DAY,
    data: { label: title },
    disabled: !canWrite,
  });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-surface",
        isOver && "bg-primary/10 outline-2 outline-dashed outline-primary",
      )}
    >
      <PageSection prominent title={title} count={total}>
        {children}
      </PageSection>
    </div>
  );
}
