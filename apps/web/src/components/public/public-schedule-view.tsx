"use client";

import { type ActivityKind, activityKindLabelKey } from "@hackos/shared/activity-kinds";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import type { PublicEvent } from "@/components/public/public-types";
import {
  deriveViewerScheduleSegments,
  matchesScheduleSegmentFilter,
  segmentLabel,
  type ViewerScheduleSegment,
} from "@/components/public/schedule-audience-filter";
import {
  deriveScheduleCompanies,
  matchesScheduleCompanyFilter,
  scheduleLinksText,
} from "@/components/public/schedule-company-filter";
import {
  deriveScheduleKinds,
  matchesScheduleKindFilter,
} from "@/components/public/schedule-kind-filter";
import { ScheduleTimeline } from "@/components/public/schedule-timeline";
import { Spinner } from "@/components/ui/spinner";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { useHeldList } from "@/hooks/use-held-list";
import { useRsvps } from "@/hooks/use-rsvps";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";

/**
 * H47. Each read fails and retries on its own, so a rejected request cannot leave the page loading
 * forever.
 */
export function PublicScheduleView() {
  const { t, language } = useLocale();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loaded, setLoaded] = useState<PublicScheduleItem[] | null>(null);
  // H50: resolved on render, so everything below reads plain texts in the language of the moment.
  // `place` is the location's own value: a chosen filter outlives a change of language.
  const items = useMemo(
    () =>
      loaded?.map((item) => ({
        ...item,
        ...resolveScheduleText(item, language),
        place: item.location,
      })) ?? null,
    [loaded, language],
  );
  const [eventLoading, setEventLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [eventError, setEventError] = useState<unknown>(null);
  const [scheduleError, setScheduleError] = useState<unknown>(null);
  const loadError = eventError ?? scheduleError;
  // H59 follow-up: options come from what this caller received, never a static list.
  const [segmentFilter, setSegmentFilter] = useState<Set<ViewerScheduleSegment>>(new Set());
  // Independent of the audience filter, so the two combine.
  const [search, setSearch] = useState("");
  const [locations, setLocations] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState<Set<string>>(new Set());
  const [kindFilter, setKindFilter] = useState<Set<ActivityKind>>(new Set());
  // The signed-in attendee's own RSVP answers.
  const { me } = useSessionContext();
  const rsvps = useRsvps(me?.hasEventAccess ? me.id : null);
  const answers = useMemo(
    () => new Map((rsvps.items ?? []).map((item) => [item.activityId, item.answer])),
    [rsvps.items],
  );
  const [attendanceFilter, setAttendanceFilter] = useState<Set<string>>(new Set());

  const loadEvent = useCallback(async () => {
    setEventLoading(true);
    setEventError(null);
    try {
      setEvent(await getPublicEvent());
    } catch (error) {
      setEventError(error);
    } finally {
      setEventLoading(false);
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true);
    setScheduleError(null);
    try {
      const { items } = await logisticsApi.viewerSchedule();
      setLoaded(items);
    } catch (error) {
      setScheduleError(error);
    } finally {
      setScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadEvent(), loadSchedule()]);
  }, [loadEvent, loadSchedule]);

  const audienceRoles = useAudienceRoles({ enabled: Boolean(me) });
  const availableSegments = useMemo(
    () => deriveViewerScheduleSegments(items ?? [], audienceRoles.names),
    [items, audienceRoles.names],
  );
  const availableCompanies = useMemo(() => deriveScheduleCompanies(items ?? []), [items]);
  const availableKinds = useMemo(() => deriveScheduleKinds(items ?? []), [items]);
  const displayedItems = useMemo(
    () =>
      items?.filter(
        (item) =>
          matchesScheduleSegmentFilter(item, segmentFilter) &&
          matchesScheduleKindFilter(item, kindFilter) &&
          matchesScheduleCompanyFilter(item, companyFilter) &&
          (!attendanceFilter.size || attendanceFilter.has(answers.get(item.id) ?? "")) &&
          (!locations.length || locations.includes(item.place ?? "")) &&
          normalizeSearchText(
            `${item.title} ${item.description ?? ""} ${item.location ?? ""} ${scheduleLinksText(item)}`,
          ).includes(normalizeSearchText(search)),
      ) ?? null,
    [items, segmentFilter, kindFilter, companyFilter, attendanceFilter, answers, locations, search],
  );
  // H47, H55: answering under "going" keeps the activity until the filters change.
  const held = useHeldList(displayedItems ?? [], (item) => item.id, {
    scope: JSON.stringify([
      [...segmentFilter],
      [...kindFilter],
      [...companyFilter],
      [...attendanceFilter],
      locations,
      search,
    ]),
    source: items ?? [],
  });
  const answered = [...answers.values()].some((answer) => answer === "yes" || answer === "unsure");
  const filters: FilterDefinition[] = [
    ...(answered
      ? [
          {
            id: "attendance",
            label: t("scheduleMyAttendance"),
            icon: CheckCircleIcon,
            type: "multiple" as const,
            value: [...attendanceFilter],
            onChange: (values: string[]) => setAttendanceFilter(new Set(values)),
            options: [
              { value: "yes", label: t("scheduleGoing") },
              { value: "unsure", label: t("rsvpUnsure") },
            ],
          },
        ]
      : []),
    ...(availableKinds.length > 1
      ? [
          {
            id: "kind",
            label: t("scheduleKindColumn"),
            icon: CalendarDotsIcon,
            type: "multiple" as const,
            value: [...kindFilter],
            onChange: (values: string[]) => setKindFilter(new Set(values as ActivityKind[])),
            options: availableKinds.map((kind) => ({
              value: kind,
              label: t(activityKindLabelKey(kind)),
              color: `var(--schedule-${kind})`,
            })),
          },
        ]
      : []),
    ...(availableCompanies.length > 0
      ? [
          {
            id: "company",
            label: t("scheduleCompaniesLabel"),
            icon: BuildingsIcon,
            type: "multiple" as const,
            value: [...companyFilter],
            onChange: (values: string[]) => setCompanyFilter(new Set(values)),
            options: availableCompanies.map((c) => ({ value: String(c.id), label: c.name })),
          },
        ]
      : []),
    ...(availableSegments.length > 1
      ? [
          {
            id: "audience",
            label: t("audienceFilterAction"),
            icon: UsersIcon,
            type: "multiple" as const,
            value: [...segmentFilter],
            onChange: (values: string[]) =>
              setSegmentFilter(new Set(values as ViewerScheduleSegment[])),
            options: availableSegments.map((segment) => ({
              value: segment,
              label: segmentLabel(segment, t, audienceRoles.names),
            })),
          },
        ]
      : []),
    {
      id: "location",
      label: t("locationLabel"),
      icon: MapPinIcon,
      type: "multiple" as const,
      value: locations,
      onChange: setLocations,
      options: [
        ...new Map(
          (items ?? []).flatMap((item) =>
            item.place ? [[item.place, item.location || item.place] as const] : [],
          ),
        ),
      ]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label, language)),
    },
  ].filter((filter) => filter.options.length > 0);

  return (
    <>
      {eventLoading || scheduleLoading ? (
        <div className="flex justify-center py-20">
          <Spinner className="size-6" label={t("loading")} />
        </div>
      ) : loadError ? (
        <LoadFailure
          title={t("couldNotLoadSchedule")}
          error={loadError}
          onRetry={() =>
            Promise.all([
              ...(eventError ? [loadEvent()] : []),
              ...(scheduleError ? [loadSchedule()] : []),
            ])
          }
        />
      ) : (
        event &&
        displayedItems && (
          /* The API only includes contactNote/owners for callers entitled to them, so showResponsible needs no gate. */
          <ScheduleTimeline
            renderToolbar={(controls) => (
              <ListToolbar
                search={{
                  label: t("searchSchedulePlaceholder"),
                  placeholder: t("searchSchedulePlaceholder"),
                  value: search,
                  onValueChange: setSearch,
                }}
                filters={filters}
                actions={<div className="col-span-full md:col-span-1">{controls}</div>}
              />
            )}
            rangeItems={items ?? undefined}
            items={held.items}
            timezone={event.timezone}
            eventStartsAt={event.eventStartsAt ?? event.hackingStartsAt}
            showResponsible
            emptyTitle={
              items && items.length > 0 && held.items.length === 0
                ? t("scheduleFilterNoMatches")
                : undefined
            }
          />
        )
      )}
    </>
  );
}
