"use client";

// H53: the audit trail's rows, shared by the global log and a person's trail.

import Link from "next/link";
import {
  type Column,
  DataTable,
  type DataTableProps,
  ROW_META,
} from "@/components/common/data-table";
import { MobileFacts, MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { ApiError } from "@/lib/api";
import { auditChangedFields } from "@/lib/audit-diff";
import {
  entityRef,
  getActionLabel,
  getAuditActorLabel,
  getAuditEntityHref,
  getAuditFieldLabel,
  getAuditSourceLabel,
} from "@/lib/audit-labels";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { AuditRow } from "@/lib/notifications";
import { titleWhenCut } from "@/lib/title-when-cut";

function AuditMobileRow({ row }: { row: AuditRow }) {
  const { t, language } = useLocale();
  const entityLabel = entityRef(row, t);
  const actorLabel = getAuditActorLabel(row, t);
  return (
    <MobileLinkRow
      href={`/audit/${row.id}`}
      title={
        <>
          <time className="block type-meta font-normal tabular-nums" dateTime={row.created_at}>
            {formatEventDate(row.created_at, language, "dateTime")}
          </time>
          {getActionLabel(row.action, t)}
        </>
      }
    >
      <MobileFacts
        items={[
          { id: "entity", label: `${t("colEntity")}:`, value: entityLabel },
          {
            id: "actor",
            label: `${t("colActor")}:`,
            value: (
              <>
                {actorLabel}
                {row.initiated_by && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({t("auditInitiatedBy")}: {row.initiator_name || `#${row.initiated_by}`})
                  </span>
                )}
              </>
            ),
          },
          {
            id: "source",
            label: `${t("colSource")}:`,
            value: row.source && (
              <span className="capitalize">{getAuditSourceLabel(row.source, t)}</span>
            ),
          },
        ]}
      />
    </MobileLinkRow>
  );
}

function useAuditColumns(): Column<AuditRow>[] {
  const { t, language } = useLocale();
  return [
    {
      id: "when",
      width: "w-[15%]",
      className: "whitespace-normal wrap-anywhere",
      header: t("colWhen"),
      cell: (r) => (
        <span className="text-sm">{formatEventDate(r.created_at, language, "dateTime")}</span>
      ),
    },
    {
      id: "action",
      className: "whitespace-normal wrap-anywhere",
      header: t("colAction"),
      cell: (r) => {
        const fields = [...new Set([...(r.changed_fields ?? []), ...auditChangedFields(r.after)])]
          .map((field) => getAuditFieldLabel(field, t))
          .join(", ");
        return (
          <div className="min-w-0 space-y-1">
            <span className="type-label">{getActionLabel(r.action, t)}</span>
            {fields && (
              <p {...ROW_META} {...titleWhenCut(fields)}>
                {fields}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "entity",
      width: "w-[20%]",
      className: "whitespace-normal wrap-anywhere",
      header: t("colEntity"),
      cell: (r) => {
        const href = getAuditEntityHref(r.entity_type, r.entity_id);
        return href ? (
          <Link
            href={href}
            className="text-sm hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {entityRef(r, t)}
          </Link>
        ) : (
          <span className="text-sm">{entityRef(r, t)}</span>
        );
      },
    },
    {
      id: "actor",
      width: "w-[20%]",
      className: "whitespace-normal wrap-anywhere",
      header: t("colActor"),
      cell: (r) => (
        <div className="space-y-1">
          {r.actor_id ? (
            <Link
              href={`/users/${r.actor_id}`}
              className="text-sm hover:underline"
              onClick={(e) => e.stopPropagation()}
              title={`#${r.actor_id}`}
            >
              {getAuditActorLabel(r, t)}
            </Link>
          ) : (
            <span className="text-muted-foreground text-sm">{getAuditActorLabel(r, t)}</span>
          )}
          {r.initiated_by && (
            <p {...ROW_META}>
              {t("auditInitiatedBy")}: {r.initiator_name || `#${r.initiated_by}`}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "source",
      width: "w-36",
      className: "whitespace-normal",
      header: t("colSource"),
      attribute: (r) => r.source,
      cell: (r) =>
        r.source ? <span className="capitalize">{getAuditSourceLabel(r.source, t)}</span> : null,
    },
  ];
}

function _isTransient(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
}

export function AuditTable({
  items,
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
  total: number;
  offset: number;
  limit: number;
  onOffsetChange: (offset: number) => void;
  stateKey: string;
  loading: boolean;
  error: unknown;
  onRetry: () => Promise<unknown>;
  empty: DataTableProps<AuditRow>["empty"];
  filteredEmpty?: DataTableProps<AuditRow>["filteredEmpty"];
}) {
  const { t } = useLocale();
  const columns = useAuditColumns();
  return (
    <>
      <DataTable
        label={t("auditLog")}
        columns={columns}
        data={items}
        getRowId={(r) => String(r.id)}
        stateKey={stateKey}
        skeletonMeta
        loading={loading}
        error={
          error
            ? {
                title: t("couldNotLoadAuditLog"),
                cause: error,
                onRetry: onRetry,
              }
            : undefined
        }
        getRowHref={(r) => `/audit/${r.id}`}
        renderMobileRow={(r) => <AuditMobileRow row={r} />}
        hideConstantColumns
        empty={empty}
        filteredEmpty={filteredEmpty}
      />
      <RangePager offset={offset} pageSize={limit} total={total} onOffsetChange={onOffsetChange} />
    </>
  );
}
