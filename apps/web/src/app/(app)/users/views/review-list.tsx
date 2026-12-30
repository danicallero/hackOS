"use client";

import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { KeyFacts } from "@/components/common/record-layout";
import { SkeletonRegion, SkeletonRows, SkeletonToolbar } from "@/components/common/skeletons";
import { SplitView, SplitViewHeader, SplitViewItem } from "@/components/common/split-view";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useHeldList } from "@/hooks/use-held-list";
import { useListSearch } from "@/hooks/use-list-search";
import { useSplitItem } from "@/hooks/use-split-item";
import { apiErrorText } from "@/lib/api-error-text";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  type OpenPresenceSession,
  type PresenceRepair,
  personAttendanceHref,
} from "@/lib/logistics";
import { matchesSearch } from "@/lib/search-text";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { PresenceSection } from "../../users/[id]/presence-tab";
import { RecordExitModal } from "./record-exit-modal";
import type { QueryLoadError } from "./shared";

type LoadError = QueryLoadError | undefined;

interface ReviewItem {
  id: string;
  userId: number | null;
  name: string;
  problem: "duplicate" | "noSignals" | "pendingRemoval";
  since: string;
}

const fullName = (row: { name: string | null; surname: string | null }) =>
  [row.name, row.surname].filter(Boolean).join(" ").trim();

export function reviewItems(
  repairs: PresenceRepair[],
  sessions: OpenPresenceSession[],
): ReviewItem[] {
  return [
    ...repairs.map((row) => ({
      id: `duplicate:${row.secondLogId}`,
      userId: row.userId,
      name: fullName(row) || `#${row.userId}`,
      problem: "duplicate" as const,
      since: row.from,
    })),
    // A session without a person belongs to an account awaiting removal (H54).
    ...sessions
      .filter((row) => row.userId == null || row.stale)
      .map((row) => ({
        id: row.userId == null ? `pending:${row.sessionId}` : `stale:${row.userId}`,
        userId: row.userId ?? null,
        name: row.userId == null ? "" : fullName(row) || `#${row.userId}`,
        problem: row.userId == null ? ("pendingRemoval" as const) : ("noSignals" as const),
        since: row.since,
      })),
  ];
}

const PROBLEMS = {
  duplicate: { label: "duplicateEntry" },
  noSignals: { label: "noSignals" },
  pendingRemoval: { label: "pendingRemoval" },
} as const;

/** H24 */
export function ReviewList({
  items,
  loading,
  errors,
  canRecordExit,
  onExitRecorded,
}: {
  items: ReviewItem[];
  loading: boolean;
  errors: LoadError[];
  canRecordExit: boolean;
  onExitRecorded: () => void;
}) {
  const { language, t } = useLocale();
  const timeFmt = eventDateFormat(language, "dayMonthTime");
  const [recordingExit, setRecordingExit] = useState(false);
  const { open: exitOpen, value: exiting, key: exitKey } = useOverlayPresence(recordingExit);
  // Open sessions share this page, so this list needs its own URL key.
  const search = useListSearch("review");
  const failed = errors.filter((error) => error !== undefined);
  const since = (row: ReviewItem) => timeFmt.format(new Date(row.since));
  const problem = (row: ReviewItem) =>
    row.problem === "duplicate" ? (
      <StatusBadge tone="danger">{t(PROBLEMS.duplicate.label)}</StatusBadge>
    ) : (
      <span className="text-sm">{t(PROBLEMS[row.problem].label)}</span>
    );
  const action = (row: ReviewItem) =>
    row.problem === "pendingRemoval" && canRecordExit ? (
      <Button variant="outline" size="xs" onClick={() => setRecordingExit(true)}>
        {t("registerExit")}
      </Button>
    ) : null;
  const href = (row: ReviewItem) => (row.userId == null ? null : personAttendanceHref(row.userId));

  const [selectedKey, setSelectedKey] = useSplitItem();
  // The list has two sources: a linked item may arrive with the second one.
  const [settled, setSettled] = useState(!loading);
  if (!loading && !settled) setSettled(true);
  const awaited = !settled && selectedKey !== null && !items.some((row) => row.id === selectedKey);
  const visible = items.filter((row) =>
    matchesSearch(`${row.userId ?? ""} ${row.name}`, search.query),
  );
  const held = useHeldList(visible, (row) => row.id, {
    scope: search.query,
    source: items,
    reading: selectedKey,
  });

  return (
    <PageSection prominent title={t("toReview")}>
      <div className="space-y-3">
        {failed.map((error) =>
          items.length === 0 ? (
            <LoadFailure
              key={error.title}
              title={error.title}
              error={error.cause}
              onRetry={error.onRetry}
            />
          ) : (
            <ContextualError
              key={error.title}
              message={apiErrorText(error.cause, t, error.title)}
              error={error.cause}
              onRetry={error.onRetry}
            />
          ),
        )}
        {(loading && items.length === 0) || awaited ? (
          <SkeletonRegion>
            <SkeletonToolbar filters={0} />
            <SkeletonRows rows={4} meta />
          </SkeletonRegion>
        ) : items.length === 0 && held.items.length === 0 ? (
          failed.length === 0 && <EmptyState inline art="done" title={t("nothingToReview")} />
        ) : (
          <SplitView
            label={t("toReview")}
            storageKey="presence-review"
            items={held.items}
            getKey={(row) => row.id}
            selectedKey={selectedKey}
            onSelectedKeyChange={setSelectedKey}
            toolbar={
              <ListToolbar
                search={{
                  label: t("searchUsers"),
                  value: search.value,
                  onValueChange: search.setValue,
                }}
              />
            }
            empty={
              <EmptyState
                art="search"
                title={t("noResultsLabel")}
                action={
                  <Button variant="outline" onClick={() => search.setValue("")}>
                    {t("clearSearch")}
                  </Button>
                }
              />
            }
            renderItem={(row) => (
              <SplitViewItem
                title={row.name || t("diaryPersonUnavailable")}
                meta={
                  <span className="flex flex-wrap items-center gap-x-3">
                    {problem(row)}
                    <span className="tabular-nums">{since(row)}</span>
                  </span>
                }
              />
            )}
            renderDetail={(row) => {
              const target = href(row);
              return (
                <div className="space-y-(--space-within-section)">
                  <SplitViewHeader
                    headingLevel={3}
                    title={row.name || t("diaryPersonUnavailable")}
                    facts={
                      <KeyFacts>
                        <span key="problem">{problem(row)}</span>
                        <span key="since" className="tabular-nums">
                          {since(row)}
                        </span>
                      </KeyFacts>
                    }
                    actions={
                      <>
                        {target && (
                          <LinkButton variant="link" href={target}>
                            {t("personRecord")}
                          </LinkButton>
                        )}
                        {action(row)}
                      </>
                    }
                  />
                  {row.userId != null && <PresenceSection userId={row.userId} />}
                </div>
              );
            }}
          />
        )}
        {exiting && (
          <RecordExitModal
            key={exitKey}
            open={exitOpen}
            onClose={() => setRecordingExit(false)}
            onSaved={() => {
              // Registering the exit resolves the problem: the person asked for it to leave the list.
              if (selectedKey !== null) held.release(selectedKey);
              setRecordingExit(false);
              onExitRecorded();
            }}
          />
        )}
      </div>
    </PageSection>
  );
}
