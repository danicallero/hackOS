import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import type { FilterMenuProps } from "@/components/filter-menu";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SegmentedControl } from "@/components/segmented-control";
import { InfoNotice } from "@/components/status-notice";
import { alert } from "@/lib/alert";
import type { HelpRequest, MyHelperProfile, RequestSort } from "@/lib/help-desk";
import { defaultHelpListPrefs, useHelpListPrefs } from "@/lib/help-list-prefs";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { canUseHelpDesk, has } from "@/lib/tabs";
import { useHelpResource } from "@/lib/use-help-resource";
import { helpClosedText, useHelpSchedule } from "@/lib/use-help-schedule";
import { space } from "@/theme";
import { HelpPage, type HelpPageMenu, HelpText } from "./primitives";
import { HelpRequestList } from "./requests-screen";
import { HELP_STATUS } from "./rows";

/** The segmented control: 44 pt segments inside a 2 pt frame. */
const SWITCHER_HEIGHT = 48;

/** Only the two directions get a symbol: a list or flag would not say what the order is. */
const SORT_ICON = {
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
  const open = useHelpResource<{ requests: HelpRequest[] }>(allowed && helper ? OPEN_PATH : null);
  const claims = useHelpResource<{ requests: HelpRequest[] }>(allowed && helper ? TEAM_PATH : null);
  // Claimed ones first so an equal sort keeps the work in progress ahead of the queue.
  const helping = useMemo(
    () => ({
      data:
        open.data || claims.data
          ? { requests: [...(claims.data?.requests ?? []), ...(open.data?.requests ?? [])] }
          : null,
      loading: open.loading || claims.loading,
      error: claims.error ?? open.error,
      load: () => Promise.all([open.load(), claims.load()]).then(() => {}),
    }),
    [open, claims],
  );
  const list = view === "help" ? helping : mine;
  // The helper's views join once their eligibility answers: keep the switcher's room meanwhile.
  const switcherPending =
    canRequest &&
    has(capabilities, CAPABILITIES.HELPDESK_OFFER) &&
    profile.data === null &&
    !profile.error;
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
    ...(helper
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
  const { prefs, update, reset } = useHelpListPrefs(view);
  const { sort, statuses, challengeIds, mineOnly, groupBy } = prefs;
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
  const filtering = statuses.length > 0 || challengeIds.length > 0 || mineOnly;
  // The submenu shows the filtered state's symbol, and "+n" for each further one.
  const counted = (name: string, count: number) => (count > 1 ? `${name} +${count - 1}` : name);
  const statusMenu = counted(t("helpFilterStatus"), statuses.length);
  const challengeMenu = counted(t("helpChallenge"), challengeIds.length);
  const firstStatus = statusKeys.find((status) => statuses.includes(status));
  const statusMenuIcon = firstStatus ? HELP_STATUS[firstStatus].icon : undefined;
  const challengeMenuIcon = challengeIds.length > 0 ? ("flag" as const) : undefined;
  const customized = filtering || groupBy !== "status";
  const entries: (FilterMenuProps["items"][number] & { onPress: () => void })[] = [
    ...sortLabels.map(([value, key]) => ({
      id: `sort:${value}`,
      label: t(key),
      icon: value === "newest" || value === "oldest" ? SORT_ICON[value] : undefined,
      section: t("helpSort"),
      selected: sort === value,
      onPress: () => update({ sort: value }),
    })),
    {
      id: "all",
      label: t("helpFilterAll"),
      icon: "square.grid.2x2" as const,
      section: t("scheduleFilter"),
      selected: !filtering,
      onPress: () => update({ statuses: [], challengeIds: [], mineOnly: false }),
    },
    ...statusKeys.map((status) => ({
      id: `status:${status}`,
      label: t(HELP_STATUS[status].label),
      icon: HELP_STATUS[status].icon,
      section: t("scheduleFilter"),
      submenu: statusMenu,
      submenuIcon: statusMenuIcon,
      selected: statuses.includes(status),
      onPress: () => update({ statuses: toggle(statuses, status) }),
    })),
    ...(view === "help"
      ? [
          {
            id: "mineOnly",
            label: t("helpFilterMineOnly"),
            icon: "person" as const,
            section: t("scheduleFilter"),
            selected: mineOnly,
            onPress: () => update({ mineOnly: !mineOnly }),
          },
        ]
      : []),
    ...challenges.map((challenge) => ({
      id: `challenge:${challenge.id}`,
      label: challenge.name,
      icon: "flag" as const,
      section: t("scheduleFilter"),
      submenu: challengeMenu,
      submenuIcon: challengeMenuIcon,
      selected: challengeIds.includes(challenge.id),
      onPress: () => update({ challengeIds: toggle(challengeIds, challenge.id) }),
    })),
    ...(["status", "challenge"] as const).map((value) => ({
      id: `group:${value}`,
      label: t(value === "status" ? "helpGroupStatus" : "helpGroupChallenge"),
      submenu: `${t("helpGroup")}: ${t(groupBy === "status" ? "helpGroupStatus" : "helpGroupChallenge")}`,
      selected: groupBy === value,
      onPress: () => update({ groupBy: value }),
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
              items: entries.map(
                ({ id, label, icon, section, selected, submenu, submenuIcon, onPress }) => ({
                  id,
                  title: label,
                  icon,
                  section,
                  selected,
                  submenu,
                  submenuIcon,
                  onPress,
                }),
              ),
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
                filters={{ statuses, challengeIds, handledBy: mineOnly ? me?.id : null }}
                sort={sort}
                groupBy={groupBy}
                onClearFilters={reset}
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
