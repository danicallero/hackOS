"use client";

import { type ActivityKind, activityKindLabelKey } from "@hackos/shared/activity-kinds";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { Spinner } from "@/components/common/spinner";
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
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { useHeldList } from "@/hooks/use-held-list";
import { useRsvps } from "@/hooks/use-rsvps";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";

/**
 * The public schedule combines the event and activity reads required by H47.
 * Each read has its own retryable failure state so a rejected request cannot
 * leave the public page in an infinite loading state. `/timetable` is the one
 * route for signed-in and signed-out viewers; its title lives in the Home
 * layout. Search and categorical filters are owned here so both shells share controls.
 */
export function PublicScheduleView() {
  const { t, language } = useLocale();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [items, setItems] = useState<PublicScheduleItem[] | null>(null);
  const [eventLoading, setEventLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [eventError, setEventError] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  // The viewer's own audience filter (H59 follow-up) — options are exactly
  // the segments actually present in what this caller received, never a
  // static list, so it's always as permissive (and no more) as their real
  // access. See schedule-audience-filter.tsx.
  const [segmentFilter, setSegmentFilter] = useState<Set<ViewerScheduleSegment>>(new Set());
  // Companion filter by activity kind (talk/workshop/meal/…) — independent of
  // the audience filter above, so a viewer can combine "just mentor items"
  // with "just workshops" instead of picking one axis.
  const [search, setSearch] = useState("");
  const [locations, setLocations] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState<Set<string>>(new Set());
  const [kindFilter, setKindFilter] = useState<Set<ActivityKind>>(new Set());
  // The signed-in attendee's own answers (RSVP), so what they said they will attend is one filter away.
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
      setEventError(apiErrorText(error, t, t("publicEventUnavailable")));
    } finally {
      setEventLoading(false);
    }
  }, [t]);

  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true);
    setScheduleError(null);
    try {
      const { items } = await logisticsApi.viewerSchedule();
      // Resolve each item's title/description into the viewer's language here
      // (H50 extension) so ScheduleTimeline and everything downstream can
      // keep reading plain item.title/item.description unchanged.
      setItems(items.map((item) => ({ ...item, ...resolveScheduleText(item, language) })));
    } catch (error) {
      setScheduleError(apiErrorText(error, t, t("couldNotLoadSchedule")));
    } finally {
      setScheduleLoading(false);
    }
  }, [t, language]);

  // Fetch event and schedule on mount or language change; callbacks manage independent
  // error/loading states for decoupled failure recovery, making setState expected here.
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
          (!locations.length || locations.includes(item.location ?? "")) &&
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
        ...new Set(
          (items ?? [])
            .map((item) => item.location)
            .filter((location): location is string => Boolean(location)),
        ),
      ]
        .sort((a, b) => a.localeCompare(b, language))
        .map((location) => ({ value: location, label: location })),
    },
  ].filter((filter) => filter.options.length > 0);

  return (
    <>
      {eventLoading || scheduleLoading ? (
        <div className="flex justify-center py-20" role="status" aria-busy="true">
          <Spinner className="size-6" />
          <span className="sr-only">{t("loading")}</span>
        </div>
      ) : eventError || scheduleError ? (
        <div className="space-y-4">
          {eventError && <ContextualError message={eventError} onRetry={() => void loadEvent()} />}
          {scheduleError && (
            <ContextualError message={scheduleError} onRetry={() => void loadSchedule()} />
          )}
        </div>
      ) : (
        event &&
        displayedItems && (
          /* showResponsible is safe unconditionally: the API only ever
             includes contactNote/owners for callers entitled to see them
             (staff, or a sponsor rep on their own sponsor-tagged items) —
             this page reuses that same /api/public/activities payload for
             /timetable for every viewer, so a sponsor rep landing here
             (the "schedule" nav item has no sponsor gate) still sees the
             contact info the API already sent. */
          <ScheduleTimeline
            renderToolbar={(controls) => (
              <ListToolbar
                search={{
                  label: t("search"),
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
