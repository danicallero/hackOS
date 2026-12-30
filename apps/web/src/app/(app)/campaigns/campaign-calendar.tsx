"use client";

import type { CampaignDeliveryKind, CampaignOutgoing } from "@hackos/shared/campaigns";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import Link from "next/link";
import { useMemo, useState } from "react";
import { eventToday } from "@/components/common/calendar";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { PageSection, RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { SectionRecords } from "@/components/common/section-records";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { HoverHint } from "@/components/ui/tooltip";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { DELIVERY_KIND, deliveryState, NETWORK } from "@/lib/campaign-delivery-copy";
import {
  datedKey,
  dayOf,
  gridRange,
  outgoingApi,
  UNDATED_PAGE_SIZE,
  undatedKey,
} from "@/lib/campaign-outgoing";
import { formatEventClock, formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { type Translate, useLocale } from "@/lib/i18n";
import { addDays, addMonths, dayToUtc, monthWeeks, weekdayNames } from "@/lib/typed-date";
import { cn } from "@/lib/utils";
import { CampaignStateBadge } from "./state-badge";

type Kind = CampaignDeliveryKind | "all";
const ICONS = { email: EnvelopeSimpleIcon, social: ShareNetworkIcon };

export const outgoingHref = ({ campaign, id }: CampaignOutgoing) =>
  `/campaigns/${campaign.id}/deliveries/${id}`;

/** A post is told by its network, which says more than that it is a post. */
const channelName = ({ kind, network }: CampaignOutgoing, t: Translate) =>
  network ? NETWORK[network] : t(DELIVERY_KIND[kind]);

/**
 * The month this week ends in. In the last days of a month its grid still has today, and what comes
 * next instead of four weeks that are over.
 */
const openingMonth = (today: string) => {
  const weekday = (dayToUtc(today).getUTCDay() + 6) % 7;
  return `${addDays(today, 6 - weekday).slice(0, 7)}-01`;
};

/** #1420: everything that goes out of the edition by day, and what still has no day. */
export function CampaignCalendar() {
  const { t, language } = useLocale();
  const timeZone = useEventTimeZone();
  const today = eventToday();
  const [month, setMonth] = useState(() => openingMonth(today));
  const [kind, setKind] = useState<Kind>("all");
  const range = useMemo(() => gridRange(month, timeZone), [month, timeZone]);
  const dated = usePagedResource(datedKey(range, kind), (signal) =>
    outgoingApi.dated(range, kind, signal),
  );
  const byDay = useMemo(() => {
    const days = new Map<string, CampaignOutgoing[]>();
    for (const item of dated.data ?? []) {
      if (!item.outAt) continue;
      const day = dayOf(item.outAt, timeZone);
      days.set(day, [...(days.get(day) ?? []), item]);
    }
    return days;
  }, [dated.data, timeZone]);

  return (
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
          <SegmentedControl
            label={t("campaignOutgoingKind")}
            value={kind}
            onValueChange={(next) => setKind(next as Kind)}
            items={[
              { value: "all", label: t("viewAll") },
              { value: "email", label: t("campaignEmails") },
              { value: "social", label: t("campaignPosts") },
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
      <div className="grid gap-x-(--column-gap) gap-y-(--page-section-gap) xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0" aria-busy={dated.loading || undefined}>
          <MonthGrid month={month} today={today} byDay={byDay} />
          <MonthAgenda byDay={byDay} loading={dated.initialLoading} />
        </div>
        <Undated key={kind} kind={kind} />
      </div>
    </div>
  );
}

function MonthGrid({
  month,
  today,
  byDay,
}: {
  month: string;
  today: string;
  byDay: Map<string, CampaignOutgoing[]>;
}) {
  const { language } = useLocale();
  return (
    <table className="w-full table-fixed border-collapse max-md:hidden">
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
              <td key={day} className="h-28 border-l p-1 align-top first:border-l-0">
                <time
                  dateTime={day}
                  aria-current={day === today ? "date" : undefined}
                  className={cn(
                    "inline-flex size-6 items-center justify-center rounded-full type-meta tabular-nums",
                    day === today
                      ? "bg-primary font-semibold text-primary-foreground"
                      : day.slice(0, 7) !== month.slice(0, 7) && "opacity-60",
                  )}
                >
                  {Number(day.slice(8))}
                </time>
                <ul className="mt-1 space-y-1">
                  {byDay.get(day)?.map((item) => (
                    <li key={item.id}>
                      <DayItem item={item} />
                    </li>
                  ))}
                </ul>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DayItem({ item }: { item: CampaignOutgoing }) {
  const { t, language } = useLocale();
  const Icon = ICONS[item.kind];
  const state = deliveryState(item);
  return (
    <HoverHint text={`${item.name}, ${item.campaign.name}`}>
      <Link
        href={outgoingHref(item)}
        className={cn(
          "block min-w-0 rounded-control bg-muted px-1.5 py-1 text-xs hover:bg-accent focus-outline",
          state.tone === "danger" && "text-destructive",
        )}
      >
        <span className="line-clamp-2 font-medium wrap-break-word">{item.name}</span>
        <span className="mt-0.5 flex items-center gap-1">
          <Icon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="tabular-nums">
            {item.outAt && formatEventClock(item.outAt, language)}
          </span>
          <span className="truncate">{item.network && NETWORK[item.network]}</span>
        </span>
        <span className="sr-only">{`${item.campaign.name}, ${t(state.label)}`}</span>
      </Link>
    </HoverHint>
  );
}

/** A phone reads the month as a list: seven columns leave no room for a name. */
function MonthAgenda({
  byDay,
  loading,
}: {
  byDay: Map<string, CampaignOutgoing[]>;
  loading: boolean;
}) {
  const { t, language } = useLocale();
  const days = [...byDay.keys()].sort((first, second) => first.localeCompare(second));
  if (loading) return null;
  return (
    <div className="space-y-(--page-section-gap) md:hidden">
      {days.length === 0 && <EmptyLine>{t("noCampaignOutgoing")}</EmptyLine>}
      {days.map((day) => (
        <PageSection key={day} title={formatEventDate(dayToUtc(day), language, "dateLong", "UTC")}>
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

function OutgoingRow({ item, time }: { item: CampaignOutgoing; time?: string | null }) {
  const { t } = useLocale();
  return (
    <MobileLinkRow title={item.name} href={outgoingHref(item)}>
      {time && <span className="tabular-nums">{time}</span>}
      <span>{channelName(item, t)}</span>
      <span>{item.campaign.name}</span>
      <CampaignStateBadge state={deliveryState(item)} />
    </MobileLinkRow>
  );
}

function Undated({ kind }: { kind: Kind }) {
  const { t } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(undatedKey(kind, offset), (signal) =>
    outgoingApi.undated(kind, offset, signal),
  );
  const total = page.data?.total ?? 0;
  return (
    <PageSection prominent title={t("campaignUndated")} count={total}>
      <SectionRecords
        query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
        failure={t("couldNotLoadCampaignDeliveries")}
        empty={<EmptyState art="megaphone" title={t("noCampaignUndated")} />}
      >
        {(items) => (
          <RowList>
            {items.map((item) => (
              <OutgoingRow key={item.id} item={item} />
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={UNDATED_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
    </PageSection>
  );
}
