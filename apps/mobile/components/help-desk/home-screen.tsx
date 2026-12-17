import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu";
import { ListFooter } from "@/components/list-footer";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SegmentedControl } from "@/components/segmented-control";
import { InfoNotice } from "@/components/status-notice";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import type { HelpRequest, MyHelperProfile, RequestSort } from "@/lib/help-desk";
import { defaultHelpListPrefs, useHelpListPrefs } from "@/lib/help-list-prefs";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { canUseHelpDesk, has } from "@/lib/tabs";
import { useHelpResource } from "@/lib/use-help-resource";
import { helpClosedText, useHelpSchedule } from "@/lib/use-help-schedule";
import { useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { space } from "@/theme";
import { HelpPage, type HelpPageMenu, HelpText } from "./primitives";
import { HelpRequestList } from "./requests-screen";
import { HELP_STATUS } from "./rows";

const requestId = (request: HelpRequest) => request.id;

function useInboxList(path: string, enabled: boolean, exhaust: boolean) {
  const fetchPage = useCallback(
    async (offset: number, limit: number, signal?: AbortSignal) => {
      const { requests, total } = await apiFetch<{ requests: HelpRequest[]; total?: number }>(
        `${path}&limit=${limit}&offset=${offset}`,
        { signal },
      );
      return { items: requests, total };
    },
    [path],
  );
  const pages = usePageWindow(fetchPage);
  const resource = useHelpResource(enabled ? path : null, pages.fetcher);
  const list = useInfiniteList({ window: pages, resource, keyOf: requestId, exhaust });
  return { ...resource, ...list };
}

/** The segmented control: 44 pt segments inside a 2 pt frame. */
const SWITCHER_HEIGHT = 48;

const SORT_ICON = {
  queue: "person.3.sequence",
  newest: "arrow.down",
  oldest: "arrow.up",
} as const;

type RequestView = "help" | "mine";
const MINE_PATH = "/api/helpdesk/requests/mine";
const OPEN_PATH = "/api/helpdesk/inbox?scope=open";
const TEAM_PATH = "/api/helpdesk/inbox?scope=team";
const VIEW_LABEL: Record<RequestView, MessageKey> = {
  help: "helpViewHelp",
  mine: "helpMine",
};

/**
 * H64-H67: Help desk tab root. Participants land on their own requests; helpers land on where
 * they can help (their assignments, then the open queue); people holding both switch between
 * the two, helping first.
 * Request help is the trailing toolbar action; directory, coverage and helper
 * setup are one labeled group above the requests, whose live and closed
 * entries sit in their own sections.
 */
export function HelpDeskScreen() {
  const { t, language } = useLocale();
  const router = useRouter();
  const { me } = useMeContext();
  const capabilities = me?.capabilities ?? [];
  const allowed = canUseHelpDesk(capabilities);
  const canRequest = has(capabilities, CAPABILITIES.HELPDESK_REQUEST);
  const profile = useHelpResource<MyHelperProfile>("/api/me/helper-profile");
  const hours = useHelpSchedule(allowed && canRequest);
  const helper = has(capabilities, CAPABILITIES.HELPDESK_OFFER) && profile.data?.eligible === true;
  const views: RequestView[] = [
    ...(helper ? (["help"] as const) : []),
    ...(canRequest ? (["mine"] as const) : []),
  ];
  const [chosen, setChosen] = useState<RequestView | null>(null);
  const view = chosen && views.includes(chosen) ? chosen : views[0];
  const canCover = has(capabilities, CAPABILITIES.HELPDESK_COVERAGE);
  // Every view stays loaded while the person switches between them, so a tab change swaps rows
  // already in memory instead of blanking the list.
  const mine = useHelpResource<{ requests: HelpRequest[] }>(
    allowed && canRequest ? MINE_PATH : null,
  );
  // Filters, other orders and challenge groups are applied here, so they need every request.
  const helpPrefs = useHelpListPrefs("help").prefs;
  const exhaust =
    view === "help" &&
    (helpPrefs.statuses.length > 0 ||
      helpPrefs.challengeIds.length > 0 ||
      helpPrefs.sort !== defaultHelpListPrefs("help").sort ||
      helpPrefs.groupBy === "challenge");
  const open = useInboxList(OPEN_PATH, allowed && helper, exhaust);
  const claims = useInboxList(TEAM_PATH, allowed && helper, exhaust);
  // Claimed ones first so an equal sort keeps the work in progress ahead of the queue.
  const helping = useMemo(() => {
    const shared = {
      loading: open.loading || claims.loading,
      error: claims.error ?? open.error,
      load: () => Promise.all([open.load(), claims.load()]).then(() => {}),
    };
    if (!open.data && !claims.data) return { ...shared, data: null };
    const claimed = claims.data?.items ?? [];
    const seen = new Set(claimed.map((request) => request.id));
    const merged = [
      ...claimed,
      ...(open.data?.items ?? []).filter((request) => !seen.has(request.id)),
    ];
    return { ...shared, data: { requests: merged } };
  }, [open, claims]);
  // Claimed requests come first in the team list, so the rest of its total is closed ones.
  const totals =
    open.data?.total !== undefined && claims.data?.total !== undefined
      ? {
          available: open.data.total,
          closed:
            claims.data.total -
            claims.data.items.filter((request) => !HELP_STATUS[request.status].closed).length,
        }
      : undefined;
  const helpingView = view === "help";
  const list = view === "help" ? helping : mine;
  // The helper's views join once their eligibility answers: keep the switcher's room meanwhile.
  const switcherPending =
    canRequest &&
    has(capabilities, CAPABILITIES.HELPDESK_OFFER) &&
    profile.data === null &&
    !profile.error;
  // Holding the capability is what the server calls eligible, so only its explicit no removes the
  // entry: the bar button then keeps one shape while the profile loads or fails to.
  const offersHelp =
    has(capabilities, CAPABILITIES.HELPDESK_OFFER) && profile.data?.eligible !== false;
  const menuItems: HelpPageMenu["items"] = [
    {
      id: "helpers",
      title: t("helpHelpers"),
      icon: "person.2",
      onPress: () => router.push("/(tabs)/help-desk/helpers"),
    },
    ...(canCover
      ? [
          {
            id: "coverage",
            title: t("helpCoverage"),
            icon: "chart.bar",
            onPress: () => router.push("/(tabs)/help-desk/coverage"),
          },
        ]
      : []),
    ...(offersHelp
      ? [
          {
            id: "profile",
            title: t("helpMyProfile"),
            icon: "person.crop.circle",
            onPress: () => router.push("/helper-profile"),
          },
        ]
      : []),
  ];
  const { prefs, update } = useHelpListPrefs(view);
  const { sort, statuses, challengeIds, groupBy } = prefs;
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  const challenges = [
    ...new Map(
      (list.data?.requests ?? []).flatMap((request) =>
        request.challenge ? [[request.challenge.id, request.challenge] as const] : [],
      ),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  // Only the open queue has a position to order by: its null sort is that first-come order.
  const sortLabels: [RequestSort | null, MessageKey][] = [
    ...(view === "help" ? [[null, "helpSortQueue"] as [null, MessageKey]] : []),
    ["newest", "helpSortNewest"],
    ["oldest", "helpSortOldest"],
  ];
  const statusKeys = (Object.keys(HELP_STATUS) as HelpRequest["status"][]).filter(
    (status) => view === "mine" || status !== "cancelled",
  );
  const filtering = statuses.length > 0 || challengeIds.length > 0;
  // The menu puts a checkmark beside a submenu with a choice on.
  const customized = filtering || groupBy !== "status";
  const entries: (FilterMenuProps["items"][number] & { onPress: () => void })[] = [
    ...(["status", "challenge"] as const).map((value) => ({
      id: `group:${value}`,
      label: t(value === "status" ? "helpGroupStatus" : "helpGroupChallenge"),
      icon: value === "status" ? ("hourglass" as const) : ("trophy" as const),
      section: t("helpGroup"),
      choice: true,
      selected: groupBy === value,
      onPress: () => update({ groupBy: value }),
    })),
    ...sortLabels.map(([value, key]) => ({
      id: `sort:${value}`,
      label: t(key),
      icon: SORT_ICON[value ?? "queue"],
      submenu: t("helpSort"),
      submenuIcon: "arrow.up.arrow.down" as const,
      selected: sort === value,
      onPress: () => update({ sort: value }),
    })),
    {
      id: "all",
      label: t("helpFilterAll"),
      icon: "square.grid.2x2" as const,
      section: t("scheduleFilter"),
      selected: !filtering,
      onPress: () => update({ statuses: [], challengeIds: [] }),
    },
    ...statusKeys.map((status) => ({
      id: `status:${status}`,
      label: t(HELP_STATUS[status].label),
      icon: HELP_STATUS[status].icon,
      section: t("scheduleFilter"),
      submenu: t("helpFilterStatus"),
      submenuIcon: "hourglass" as const,
      marksSelection: true,
      selected: statuses.includes(status),
      onPress: () => update({ statuses: toggle(statuses, status) }),
    })),
    ...challenges.map((challenge) => ({
      id: `challenge:${challenge.id}`,
      label: challenge.name,
      icon: "trophy" as const,
      section: t("scheduleFilter"),
      submenu: t("helpChallenge"),
      submenuIcon: "trophy" as const,
      marksSelection: true,
      selected: challengeIds.includes(challenge.id),
      onPress: () => update({ challengeIds: toggle(challengeIds, challenge.id) }),
    })),
  ];
  // H64: one active request per person, so the form is not opened to be refused on send.
  const newRequest = () => {
    const active = mine.data?.requests.find(
      (request) => request.status === "open" || request.status === "claimed",
    );
    if (!active) {
      router.push("/help-desk/new-request");
      return;
    }
    alert(t("helpActiveRequest"), undefined, [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("helpViewRequest"),
        isPreferred: true,
        onPress: () =>
          router.push({ pathname: "/help-desk/request/[id]", params: { id: active.id } }),
      },
    ]);
  };
  return (
    <HelpPage
      title={t("helpDesk")}
      showBack={false}
      fixedTitle
      menu={allowed ? { label: t("helpMore"), items: menuItems } : undefined}
      filterMenu={
        allowed
          ? {
              label: t("scheduleFilter"),
              active: customized || sort !== defaultHelpListPrefs(view ?? "mine").sort,
              items: entries.map((entry) => ({ ...entry, title: entry.label })),
            }
          : undefined
      }
      onEndReached={
        helpingView
          ? () => {
              claims.onEndReached();
              open.onEndReached();
            }
          : undefined
      }
      refresh={() =>
        Promise.all([profile.load(), mine.load(), open.load(), claims.load()]).then(() => {})
      }
      action={
        allowed && canRequest
          ? {
              icon: "hand.raised",
              label: t("helpRequest"),
              onPress: newRequest,
              disabled: hours.closed,
            }
          : undefined
      }
    >
      {!allowed ? (
        <HelpText>{t("helpNoAccess")}</HelpText>
      ) : (
        <View style={{ gap: space.lg }}>
          {views.length > 1 ? (
            <SegmentedControl
              label={t("helpDesk")}
              values={views.map((value) => t(VIEW_LABEL[value]))}
              selectedIndex={views.indexOf(view)}
              onChange={(index) => setChosen(views[index])}
            />
          ) : switcherPending ? (
            <View style={{ minHeight: SWITCHER_HEIGHT }} />
          ) : null}
          {hours.closed ? (
            <InfoNotice icon="clock" text={helpClosedText(hours.schedule, language, t)} />
          ) : null}
          <View style={{ gap: space.md }}>
            {view ? (
              <HelpRequestList
                own={view === "mine"}
                resource={list}
                filters={{ statuses, challengeIds }}
                sort={sort}
                groupBy={groupBy}
                totals={helpingView && !exhaust ? totals : undefined}
                hasMore={helpingView && (open.hasMore || claims.hasMore)}
                onClearFilters={() => update({ statuses: [], challengeIds: [] })}
              />
            ) : null}
            {helpingView ? (
              <ListFooter
                loading={open.loadingMore || claims.loadingMore}
                error={claims.moreError ?? open.moreError}
                onRetry={() => {
                  void claims.loadMore();
                  void open.loadMore();
                }}
              />
            ) : null}
          </View>
          {/* The list already reports a failed load: one banner, not one per request. */}
          <RequestFeedback
            error={list.error ? null : profile.error}
            onRetry={() => void profile.load()}
          />
        </View>
      )}
    </HelpPage>
  );
}
