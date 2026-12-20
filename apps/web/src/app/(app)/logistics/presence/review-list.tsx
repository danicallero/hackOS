"use client";

import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useListSearch } from "@/hooks/use-list-search";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  type OpenPresenceSession,
  type PresenceRepair,
  personAttendanceHref,
} from "@/lib/logistics";
import { matchesSearch } from "@/lib/search-text";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { RecordExitModal } from "./record-exit-modal";

type LoadError = { message: string; onRetry: () => void } | undefined;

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
    // A session without a person is someone waiting for account removal (H54).
    ...sessions
      .filter((row) => row.userId == null || row.stale)
      .map((row) => ({
        id: row.userId == null ? `pending:${row.sessionId}` : `stale:${row.userId}`,
        userId: row.userId ?? null,
        name: row.userId == null ? "—" : fullName(row) || `#${row.userId}`,
        problem: row.userId == null ? ("pendingRemoval" as const) : ("noSignals" as const),
        since: row.since,
      })),
  ];
}

const PROBLEMS = {
  duplicate: { label: "duplicateEntry", tone: "danger" },
  noSignals: { label: "noSignals", tone: "warning" },
  pendingRemoval: { label: "pendingRemoval", tone: "neutral" },
} as const;

/** H24: everything on the door record that a person has to fix. */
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
  // A second list shares this page with open sessions, so it keeps its own URL key.
  const search = useListSearch("review");
  const failed = errors.filter((error) => error !== undefined);
  const since = (row: ReviewItem) => timeFmt.format(new Date(row.since));
  const problem = (row: ReviewItem) => (
    <StatusBadge tone={PROBLEMS[row.problem].tone}>{t(PROBLEMS[row.problem].label)}</StatusBadge>
  );
  const action = (row: ReviewItem) =>
    row.problem === "pendingRemoval" && canRecordExit ? (
      <Button variant="outline" onClick={() => setRecordingExit(true)}>
        {t("registerExit")}
      </Button>
    ) : null;
  const href = (row: ReviewItem) => (row.userId == null ? null : personAttendanceHref(row.userId));

  const columns: Column<ReviewItem>[] = [
    { id: "user", header: t("columnUser"), className: "font-medium", cell: (row) => row.name },
    { id: "problem", header: t("columnProblem"), cell: problem },
    { id: "since", header: t("columnSince"), className: "tabular-nums", cell: since },
  ];

  return (
    <section className="space-y-3">
      <h2 className="type-section-title">{t("toReview")}</h2>
      {failed.map((error) => (
        <ContextualError key={error.message} {...error} />
      ))}
      {!loading && items.length === 0 ? (
        failed.length === 0 && <EmptyState inline title={t("nothingToReview")} />
      ) : (
        <>
          <ListToolbar
            search={{
              label: t("filterUsers"),
              value: search.value,
              onValueChange: search.setValue,
            }}
          />
          <DataTable
            grid="presence-review"
            columns={columns}
            data={items.filter((row) =>
              matchesSearch(`${row.userId ?? ""} ${row.name}`, search.query),
            )}
            getRowId={(row) => row.id}
            getRowHref={href}
            getRowLabel={(row) => row.name}
            rowControl={{ width: "w-40", cell: action }}
            renderMobileRow={(row) => {
              const target = href(row);
              const facts = (
                <>
                  {problem(row)}
                  <span className="tabular-nums">{since(row)}</span>
                </>
              );
              return target ? (
                <MobileLinkRow title={row.name} href={target}>
                  {facts}
                </MobileLinkRow>
              ) : (
                <MobileRow title={row.name} name={row.name} control={action(row)}>
                  {facts}
                </MobileRow>
              );
            }}
            loading={loading}
            filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
            pageSize={10}
          />
        </>
      )}
      {exiting && (
        <RecordExitModal
          key={exitKey}
          open={exitOpen}
          onClose={() => setRecordingExit(false)}
          onSaved={() => {
            setRecordingExit(false);
            onExitRecorded();
          }}
        />
      )}
    </section>
  );
}
