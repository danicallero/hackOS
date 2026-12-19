"use client";

// H53: the audit trail's rows, shared by the global log and a person's trail.

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import { type Column, DataTable, type DataTableProps } from "@/components/common/data-table";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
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

function AuditMobileRow({ row }: { row: AuditRow }) {
  const { t, language } = useLocale();
  const entityLabel = entityRef(row, t);
  const actorLabel = getAuditActorLabel(row, t);
  return (
    <Link
      href={`/audit/${row.id}`}
      className="focus-visible:ring-ring block px-2 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <time
            className="text-muted-foreground block text-xs tabular-nums"
            dateTime={row.created_at}
          >
            {formatEventDate(row.created_at, language, "dateTime")}
          </time>
          <span className="text-sm font-semibold">{getActionLabel(row.action, t)}</span>
        </div>
        <CaretRightIcon className="text-muted-foreground mt-1 size-4 shrink-0" aria-hidden="true" />
      </div>
      <dl className="mt-2 flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 text-xs">
        <div className="flex max-w-full items-baseline gap-1 wrap-anywhere">
          <dt className="text-muted-foreground">{t("colEntity")}:</dt>
          <dd className="min-w-0">{entityLabel}</dd>
        </div>
        <div className="flex max-w-full items-baseline gap-1 wrap-anywhere">
          <dt className="text-muted-foreground">{t("colActor")}:</dt>
          <dd className="min-w-0">
            {actorLabel}
            {row.initiated_by && (
              <span className="text-muted-foreground">
                {" "}
                ({t("auditInitiatedBy")}: {row.initiator_name || `#${row.initiated_by}`})
              </span>
            )}
          </dd>
        </div>
        <div className="flex max-w-full items-baseline gap-1 wrap-anywhere">
          <dt className="text-muted-foreground">{t("colSource")}:</dt>
          <dd className="min-w-0">
            {row.source ? (
              <span className="capitalize">{getAuditSourceLabel(row.source, t)}</span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </dd>
        </div>
      </dl>
    </Link>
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
            <span className="text-sm font-medium">{getActionLabel(r.action, t)}</span>
            {fields && (
              <p className="text-muted-foreground truncate text-xs" title={fields}>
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
            <p className="text-muted-foreground text-xs">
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
      cell: (r) =>
        r.source ? (
          <span className="capitalize">{getAuditSourceLabel(r.source, t)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];
}

function isTransient(error: unknown): boolean {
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
  onRetry: () => void;
  empty: DataTableProps<AuditRow>["empty"];
  filteredEmpty?: DataTableProps<AuditRow>["filteredEmpty"];
}) {
  const { t } = useLocale();
  const columns = useAuditColumns();
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + limit, total);
  return (
    <>
      <DataTable
        columns={columns}
        data={items}
        getRowId={(r) => String(r.id)}
        stateKey={stateKey}
        loading={loading}
        error={
          error
            ? {
                message: apiErrorText(error, t, t("couldNotLoadAuditLog")),
                onRetry: isTransient(error) ? onRetry : undefined,
              }
            : undefined
        }
        getRowHref={(r) => `/audit/${r.id}`}
        getRowLabel={(r) => `${getActionLabel(r.action, t)} ${entityRef(r, t)}`}
        renderMobileRow={(r) => <AuditMobileRow row={r} />}
        empty={empty}
        filteredEmpty={filteredEmpty}
      />
      {total > 0 && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">
            {t("rangeOfTotal", { start: rangeStart, end: rangeEnd, total })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => onOffsetChange(Math.max(0, offset - limit))}
            >
              {t("previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={rangeEnd >= total}
              onClick={() => onOffsetChange(offset + limit)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
