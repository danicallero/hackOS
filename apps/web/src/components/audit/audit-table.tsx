"use client";

// H53: the audit trail's rows, shared by the global log and a person's trail.

import { AUDIT_AREAS } from "@hackos/shared/audit-events";
import {
  type AuditNames,
  type AuditReader,
  auditArea,
  auditFullSentence,
  auditSentenceText,
} from "@hackos/shared/audit-sentence";
import { useMemo } from "react";
import { AuditSentence } from "@/components/audit/audit-sentence";
import {
  type Column,
  DataTable,
  type DataTableProps,
  ROW_META,
} from "@/components/common/data-table";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { useNow } from "@/hooks/use-now";
import { type AuditGroup, groupAuditRows } from "@/lib/audit-groups";
import { useAuditReader } from "@/lib/audit-reader";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { AuditRow } from "@/lib/notifications";
import { relativeTime } from "@/lib/relative-time";

const NO_NAMES: AuditNames = {};

function areaLabel(row: AuditRow, reader: AuditReader): string {
  const area = auditArea(row.entity_type);
  return area && AUDIT_AREAS.includes(area) ? reader.words.areas[area] : "";
}

function useColumns(reader: AuditReader): Column<AuditGroup>[] {
  const { t, language } = useLocale();
  const now = useNow(60_000);
  return [
    {
      id: "when",
      width: "w-44",
      className: "align-top",
      header: t("colWhen"),
      cell: ({ row }) => (
        <time dateTime={row.created_at} className="block">
          <span className="block">{relativeTime(row.created_at, now, language)}</span>
          <span {...ROW_META} className="block type-meta">
            {formatEventDate(row.created_at, language, "dateTime")}
          </span>
        </time>
      ),
    },
    {
      id: "what",
      className: "whitespace-normal wrap-anywhere align-top",
      header: t("auditWhatHappened"),
      cell: ({ row, people, count }) => (
        <>
          <AuditSentence row={row} reader={reader} people={people} />
          {count > 1 && <p className="type-meta">{t("auditTimes", { count })}</p>}
        </>
      ),
    },
    {
      id: "area",
      width: "w-52",
      className: "whitespace-normal align-top",
      header: t("auditArea"),
      cell: ({ row }) => areaLabel(row, reader),
    },
  ];
}

function MobileRow({ group, reader }: { group: AuditGroup; reader: AuditReader }) {
  const { t, language } = useLocale();
  const now = useNow(60_000);
  const { row, people, count } = group;
  return (
    <MobileLinkRow
      href={`/audit/${row.id}`}
      title={
        <span className="font-normal">
          {auditSentenceText(auditFullSentence(row, reader, people))}
        </span>
      }
    >
      <time dateTime={row.created_at}>
        {relativeTime(row.created_at, now, language)},{" "}
        {formatEventDate(row.created_at, language, "dateTime")}
      </time>
      {count > 1 && <span>{t("auditTimes", { count })}</span>}
    </MobileLinkRow>
  );
}

export function AuditTable({
  items,
  names = NO_NAMES,
  total,
  offset,
  limit,
  onOffsetChange,
  stateKey,
  loading,
  error,
  onRetry,
  empty,
  filteredEmpty,
}: {
  items: AuditRow[];
  names?: AuditNames;
  total: number;
  offset: number;
  limit: number;
  onOffsetChange: (offset: number) => void;
  stateKey: string;
  loading: boolean;
  error: unknown;
  onRetry: () => Promise<unknown>;
  empty: DataTableProps<AuditGroup>["empty"];
  filteredEmpty?: DataTableProps<AuditGroup>["filteredEmpty"];
}) {
  const { t } = useLocale();
  const reader = useAuditReader(names);
  const columns = useColumns(reader);
  const groups = useMemo(() => groupAuditRows(items), [items]);
  return (
    <>
      <DataTable
        label={t("auditLog")}
        columns={columns}
        data={groups}
        getRowId={({ row }) => String(row.id)}
        stateKey={stateKey}
        skeletonMeta
        loading={loading}
        error={error ? { title: t("couldNotLoadAuditLog"), cause: error, onRetry } : undefined}
        getRowHref={({ row }) => `/audit/${row.id}`}
        renderMobileRow={(group) => <MobileRow group={group} reader={reader} />}
        empty={empty}
        filteredEmpty={filteredEmpty}
      />
      <RangePager offset={offset} pageSize={limit} total={total} onOffsetChange={onOffsetChange} />
    </>
  );
}
