import {
  type ApplicationWorkspace,
  applicationStatusLabelKey,
  statusesForWorkspace,
} from "@hackos/shared/application-workflow";
import { SSE_TOPICS } from "@hackos/shared/events";
import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { HeaderAction } from "@/components/header-actions";
import { ListFooter } from "@/components/list-footer";
import { EmptyState } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { RowList } from "@/components/page-section";
import { ProfileRow } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScoreMark } from "@/components/score-mark";
import { TitledPage } from "@/components/titled-page";
import { apiFetch } from "@/lib/api";
import { setApplicationQueue } from "@/lib/application-queue";
import { type ApplicationListEntry, applicationDate, reviewScore } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { toError } from "@/lib/to-error";
import { type Page, useInfiniteList, usePageWindow } from "@/lib/use-infinite-list";
import { useStreamRefresh } from "@/lib/use-stream-refresh";

const SEARCH_PAUSE_MS = 300;
const entryKey = (entry: ApplicationListEntry) => entry.id;

export type ApplicationSort = "submitted_at" | "avg_score";

/** H13, H14: one view of a form; by arrival, oldest first, so nobody waits longer than who came after. */
export function ApplicationList({
  title,
  header,
  actions,
  formId,
  workspace,
  sort,
  unscored,
  query: typed,
  onQuery,
  onRefresh,
  onClearFilters,
}: {
  title: string;
  header: ReactNode;
  actions: HeaderAction[];
  formId: number;
  workspace: ApplicationWorkspace;
  sort: ApplicationSort;
  /** Only the ones the reader has not scored. */
  unscored: boolean;
  query: string;
  onQuery: (query: string) => void;
  onRefresh: () => Promise<unknown>;
  onClearFilters: () => void;
}) {
  const { t, language } = useLocale();
  const { me } = useMeContext();
  const router = useRouter();
  const [query, setQuery] = useState(typed.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const fetchPage = useCallback(
    async (offset: number, limit: number): Promise<Page<ApplicationListEntry>> => {
      const params = new URLSearchParams({
        statuses: statusesForWorkspace(workspace).join(","),
        sort,
        dir: sort === "avg_score" ? "desc" : "asc",
        limit: String(limit),
        offset: String(offset),
      });
      if (query) params.set("search", query);
      if (unscored) params.set("my_review", "pending");
      const { responses, total } = await apiFetch<{
        responses: ApplicationListEntry[];
        total: number;
      }>(`/api/applications/${formId}/responses?${params}`);
      return { items: responses, total };
    },
    [formId, workspace, sort, unscored, query],
  );
  const [data, setData] = useState<Page<ApplicationListEntry> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const pages = usePageWindow(fetchPage, `${sort}-${unscored}-${query}`);
  const list = useInfiniteList({ window: pages, resource: { data, setData }, keyOf: entryKey });
  const { fetcher } = pages;
  const load = useCallback(async () => {
    try {
      setData(await fetcher());
      setError(null);
    } catch (cause) {
      setError(toError(cause));
    }
  }, [fetcher]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useStreamRefresh(() => void load(), { domains: [SSE_TOPICS.APPLICATIONS] });

  const mark = (entry: ApplicationListEntry) => {
    const average = reviewScore(entry.avg_score);
    if (!average) return undefined;
    const own = entry.reviews.some(
      (review) => review.author_id === me?.id && review.score !== null,
    );
    return {
      trailing: <ScoreMark score={average} own={own} />,
      trailingLabel: t("reviewAverageScore", { score: average }),
    };
  };

  return (
    <TitledPage
      title={title}
      backTitle={t("applications")}
      back="/(tabs)/others/account"
      actions={actions}
      onRefresh={() => Promise.all([onRefresh(), load()])}
      onEndReached={list.onEndReached}
      search={{
        label: t("scheduleSearch"),
        placeholder: t("applicationsSearchPlaceholder"),
        query: typed,
        onChange: onQuery,
      }}
    >
      {header}
      {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
      {!data && !error ? <RequestFeedback loading /> : null}
      {data && data.items.length > 0 ? (
        <RowList>
          {data.items.map((entry) => (
            <ProfileRow
              key={entry.id}
              item={{
                userId: entry.user_id,
                name: entry.name ?? entry.email,
                uri: entry.photo_url,
                subtitle:
                  workspace === "outbox" || workspace === "sent"
                    ? t(applicationStatusLabelKey(entry.status, entry.return_on_send))
                    : entry.submitted_at && applicationDate(entry.submitted_at, language),
              }}
              {...mark(entry)}
              onPress={() => {
                setApplicationQueue(data.items.map(entryKey));
                router.push({
                  pathname: "/others/applications/[id]",
                  params: { id: String(entry.id) },
                });
              }}
            />
          ))}
        </RowList>
      ) : null}
      {data?.items.length === 0 ? (
        query || unscored ? (
          <NoResultsState onClear={unscored ? onClearFilters : undefined} />
        ) : (
          <EmptyState icon="doc.text" art="inbox" title={t("applicationsListEmpty")} />
        )
      ) : null}
      <ListFooter
        loading={list.loadingMore}
        error={list.moreError}
        onRetry={() => void list.loadMore()}
      />
    </TitledPage>
  );
}
