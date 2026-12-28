import { useCallback, useEffect, useRef, useState } from "react";
import { AvatarStack } from "@/components/avatar-stack";
import { ListFooter } from "@/components/list-footer";
import { EmptyState } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { canBrowseHelpDesk, filterHelpers, type HelperCard, type HelpTopic } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { seedPeople } from "@/lib/profile-seed";
import { useHelpResource } from "@/lib/use-help-resource";
import { useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { HelpPage } from "./primitives";
import { HelpRowsSkeleton } from "./row-skeleton";
import { HelperRow, HelpGroup } from "./rows";

const HELPERS_PATH = "/api/helpdesk/helpers";
const SEARCH_DELAY_MS = 250;
const helperId = (helper: HelperCard) => helper.userId;

/** H63: the server orders available helpers first. */
export function HelpersScreen() {
  const { t } = useLocale();
  const { me } = useMeContext();
  const allowed = canBrowseHelpDesk(me?.capabilities ?? []);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim().slice(0, 80)), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const [roles, setRoles] = useState<string[]>([]);
  const [topicIds, setTopicIds] = useState<number[]>([]);
  // Roles and categories are filtered here, so choosing one loads the whole directory.
  const active = roles.length > 0 || topicIds.length > 0;
  const fetchPage = useCallback(
    async (offset: number, limit: number, signal?: AbortSignal) => {
      const base = `${HELPERS_PATH}?${search ? `q=${encodeURIComponent(search)}&` : ""}`;
      const read = (path: string) =>
        apiFetch<{ helpers: HelperCard[]; total?: number }>(path, { signal });
      const { helpers, total } = await read(`${base}limit=${limit}&offset=${offset}`);
      // Available helpers come first; their number heads the groups before every page is in.
      const inside =
        offset === 0 && total !== undefined
          ? (await read(`${base}availableNow=true&limit=1`)).total
          : undefined;
      return { items: helpers, total, inside };
    },
    [search],
  );
  const pages = usePageWindow(fetchPage, search);
  const result = useHelpResource(allowed ? HELPERS_PATH : null, pages.fetcher);
  const list = useInfiniteList({
    window: pages,
    resource: result,
    keyOf: helperId,
    exhaust: active,
  });
  const all = result.data?.items ?? [];
  // A helper's page opens on what this row already shows (H63, #935), from memory only.
  useEffect(() => {
    seedPeople(
      (result.data?.items ?? []).map((helper) => ({
        userId: helper.userId,
        displayName: helper.displayName,
        photoUrl: helper.photoUrl,
        headline: helper.headline,
        roleName: helper.visibleRoleName,
      })),
    );
  }, [result.data]);
  const helpers = result.data
    ? filterHelpers(all, { query: "", kinds: [], roles, topicIds })
    : undefined;
  // Every option seen so far, so a search never takes choices out of the menu.
  const seen = useRef({ roles: new Set<string>(), topics: new Map<number, HelpTopic>() });
  for (const helper of all) {
    if (helper.visibleRoleName) seen.current.roles.add(helper.visibleRoleName);
    for (const topic of helper.topics) seen.current.topics.set(topic.id, topic);
  }
  const roleOptions = [...seen.current.roles].sort((a, b) => a.localeCompare(b));
  const topicOptions = [...seen.current.topics.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const total = active ? undefined : result.data?.total;
  const inside = active ? undefined : result.data?.inside;
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  const filter = {
    accessibilityLabel: t("scheduleFilter"),
    active,
    items: [
      ...roleOptions.map((role) => ({
        id: `role:${role}`,
        label: role,
        selected: roles.includes(role),
        section: t("helpFilterRole"),
      })),
      ...topicOptions.map((topic) => ({
        id: `topic:${topic.id}`,
        label: topic.name,
        selected: topicIds.includes(topic.id),
        section: t("helpFilterCategory"),
      })),
      ...(active ? [{ id: "all", label: t("scheduleFilterClear"), selected: false }] : []),
    ],
    onSelect: (id: string) => {
      if (id === "all") {
        setRoles([]);
        setTopicIds([]);
      } else if (id.startsWith("role:")) {
        setRoles((list) => toggle(list, id.slice(5)));
      } else if (id.startsWith("topic:")) {
        setTopicIds((list) => toggle(list, Number(id.slice(6))));
      }
    },
  };
  return (
    <HelpPage
      title={t("helpHelpers")}
      refresh={() => result.load()}
      filter={allowed ? filter : undefined}
      onEndReached={list.onEndReached}
      search={allowed ? { placeholder: t("helpSearchHelpers"), onChange: setQuery } : undefined}
    >
      {!allowed ? (
        <EmptyState icon="lock.fill" art="locked" title={t("noAccessTitle")} />
      ) : (
        <>
          {result.loading && !result.data ? <HelpRowsSkeleton /> : null}
          <RequestFeedback error={result.error} onRetry={() => void result.load()} />
          {helpers?.length === 0 && !list.hasMore ? (
            all.length > 0 || search ? (
              <NoResultsState
                onClear={
                  active
                    ? () => {
                        setRoles([]);
                        setTopicIds([]);
                      }
                    : undefined
                }
              />
            ) : (
              <EmptyState icon="person.2" art="help" title={t("helpDeskNoHelpers")} />
            )
          ) : null}
          {[
            {
              title: t("insideVenue"),
              items: helpers?.filter((helper) => helper.present) ?? [],
              count: inside,
            },
            {
              title: t("helpOutside"),
              items: helpers?.filter((helper) => !helper.present) ?? [],
              count: total !== undefined && inside !== undefined ? total - inside : undefined,
            },
          ].map((group) =>
            group.items.length ? (
              <HelpGroup
                key={group.title}
                title={group.title}
                count={group.count ?? group.items.length}
                trailing={
                  group.items.length > 1 ? (
                    <AvatarStack
                      label={group.items.map((helper) => helper.displayName).join(", ")}
                      people={group.items.map((helper) => ({
                        userId: helper.userId,
                        name: helper.displayName,
                        photoUrl: helper.photoUrl ?? `/api/users/${helper.userId}/photo`,
                      }))}
                    />
                  ) : undefined
                }
              >
                {group.items.map((helper) => (
                  <HelperRow
                    key={helper.userId}
                    helper={helper}
                    href={{ pathname: "/help-desk/helper/[id]", params: { id: helper.userId } }}
                  />
                ))}
              </HelpGroup>
            ) : null,
          )}
          <ListFooter
            loading={list.loadingMore}
            error={list.moreError}
            onRetry={() => void list.loadMore()}
          />
        </>
      )}
    </HelpPage>
  );
}
