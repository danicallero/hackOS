"use client";

import { type AuditChange, isAuditEdit, isPrivateValue } from "@hackos/shared/audit-about";
import {
  type AuditReader,
  auditFieldLabel,
  auditShownChanges,
  auditValueText,
} from "@hackos/shared/audit-sentence";
import type { ReactNode } from "react";
import { DataTable } from "@/components/common/data-table";
import { PageSection } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { type Translate, useLocale } from "@/lib/i18n";
import type { AuditRow } from "@/lib/notifications";
import { diffWords } from "@/lib/word-diff";

const LONG_TEXT = 60;

/** A list says what came in and what went out; a long text marks the words that differ. */
function describeChange(change: AuditChange, reader: AuditReader, t: Translate): ReactNode | null {
  const { before, after } = change;
  if (Array.isArray(before) && Array.isArray(after)) {
    const known = new Set(before.map((item) => JSON.stringify(item)));
    const kept = new Set(after.map((item) => JSON.stringify(item)));
    const added = auditValueText(
      after.filter((item) => !known.has(JSON.stringify(item))),
      change,
      reader,
    );
    const removed = auditValueText(
      before.filter((item) => !kept.has(JSON.stringify(item))),
      change,
      reader,
    );
    const hasAdded = after.some((item) => !known.has(JSON.stringify(item)));
    const hasRemoved = before.some((item) => !kept.has(JSON.stringify(item)));
    if (!hasAdded && !hasRemoved) return t("auditOrderChanged");
    return (
      <>
        {hasAdded && added && <p>{t("auditListAdded", { items: added })}</p>}
        {hasRemoved && removed && <p>{t("auditListRemoved", { items: removed })}</p>}
      </>
    );
  }
  if (typeof before !== "string" || typeof after !== "string" || change.type !== "long")
    return null;
  if (isPrivateValue(before) || isPrivateValue(after)) return null;
  if (Math.max(before.length, after.length) <= LONG_TEXT) return null;
  const pieces = diffWords(before, after);
  return (
    pieces && (
      <p className="whitespace-pre-wrap">
        {pieces.map(({ text, change: kind }, index) => {
          const key = `${index}:${text}`;
          if (kind === "added")
            return (
              <ins key={key} className="bg-success/10 no-underline">
                {text}
              </ins>
            );
          if (kind === "removed")
            return (
              <del key={key} className="text-muted-foreground">
                {text}
              </del>
            );
          return <span key={key}>{text}</span>;
        })}
      </p>
    )
  );
}

/** H53: nothing at all when the sentence already says it. */
export function AuditChanges({ row, reader }: { row: AuditRow; reader: AuditReader }) {
  const { t } = useLocale();
  const changes = auditShownChanges(row);
  if (changes.length === 0) return null;

  // A creation or a deletion has one side: a record, not a comparison.
  if (!isAuditEdit(row)) {
    const deleted = changes.every((change) => change.after === undefined);
    const title = t(deleted ? "auditWhatThereWas" : "auditWhatWasSaved");
    return (
      <PageSection prominent title={title}>
        <PropertyList title={title} fold={false}>
          {changes.map((change) => (
            <Property key={change.key} label={auditFieldLabel(change, reader)}>
              {auditValueText(change.after ?? change.before, change, reader)}
            </Property>
          ))}
        </PropertyList>
      </PageSection>
    );
  }

  const side = (change: AuditChange, value: unknown) =>
    value === undefined
      ? t("auditNotSet")
      : (auditValueText(value, change, reader) ?? t("auditValueUnknown"));
  const described = changes.map((change) => ({ change, both: describeChange(change, reader, t) }));
  const compared = described.filter(({ both }) => !both).map(({ change }) => change);
  const merged = described.filter(({ both }) => both);
  return (
    <PageSection prominent title={t("auditWhatChanged")}>
      <div className="space-y-(--space-within-section)">
        {compared.length > 0 && (
          <DataTable
            label={t("auditWhatChanged")}
            columns={[
              {
                id: "field",
                header: t("auditFieldLabel"),
                width: "w-1/3",
                className: "whitespace-normal wrap-anywhere",
                cell: (change) => auditFieldLabel(change, reader),
              },
              {
                id: "before",
                header: t("beforeLabel"),
                className: "whitespace-normal wrap-anywhere",
                cell: (change) => side(change, change.before),
              },
              {
                id: "after",
                header: t("afterLabel"),
                className: "whitespace-normal wrap-anywhere",
                cell: (change) => side(change, change.after),
              },
            ]}
            data={compared}
            getRowId={(change) => change.key}
            empty={{ title: t("auditWhatChanged"), art: "clock" }}
            renderMobileRow={(change) => (
              <div className="space-y-1 py-3 text-sm">
                <p className="font-medium">{auditFieldLabel(change, reader)}</p>
                <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">{t("beforeLabel")}</dt>
                  <dd className="wrap-anywhere">{side(change, change.before)}</dd>
                  <dt className="text-muted-foreground">{t("afterLabel")}</dt>
                  <dd className="wrap-anywhere">{side(change, change.after)}</dd>
                </dl>
              </div>
            )}
          />
        )}
        {merged.length > 0 && (
          <PropertyList title={t("auditWhatChanged")} fold={false}>
            {merged.map(({ change, both }) => (
              <Property key={change.key} label={auditFieldLabel(change, reader)}>
                <div className="min-w-0 space-y-1 wrap-anywhere">{both}</div>
              </Property>
            ))}
          </PropertyList>
        )}
      </div>
    </PageSection>
  );
}
