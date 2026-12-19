"use client";

import { useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

export interface VersionHistoryChange {
  field: string;
  before: string | null;
  after: string | null;
}

export interface VersionHistoryEntry {
  id: number;
  title: string;
  createdAt: string;
  author: string | null;
  changes: VersionHistoryChange[];
  initial?: boolean;
  restorable: boolean;
  note?: string;
}

export function VersionHistoryPanel({
  entries,
  loading,
  error,
  onRetry,
  onRestore,
  description,
  restoreWarning,
  recordName,
  trigger,
  onLoadMore,
  loadingMore = false,
  defaultOpen = false,
}: {
  entries: VersionHistoryEntry[] | null;
  loading: boolean;
  error?: React.ReactNode;
  onRetry?: () => void;
  onRestore: (entry: VersionHistoryEntry, idempotencyKey: string) => Promise<void>;
  description: string;
  restoreWarning?: string;
  recordName: string;
  trigger: React.ReactNode;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  /** Opened by a link to the record's history (H74). */
  defaultOpen?: boolean;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(defaultOpen);
  const [selected, setSelected] = useState<VersionHistoryEntry | null>(null);
  const [pending, setPending] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);

  async function restore() {
    if (!selected) return;
    setPending(true);
    setRestoreError(null);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      await onRestore(selected, idempotencyKey.current);
      setSelected(null);
      idempotencyKey.current = null;
    } catch (reason) {
      setRestoreError(reason instanceof Error ? reason.message : t("couldNotRestoreVersion"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <SidePanelEditor
        open={open}
        onOpenChange={setOpen}
        title={t("versionHistory")}
        description={description}
        trigger={trigger}
        size="wide"
      >
        {error ? (
          <div className="space-y-3">
            {error}
            {onRetry && (
              <Button variant="outline" onClick={onRetry}>
                {t("retry")}
              </Button>
            )}
          </div>
        ) : loading ? (
          <Spinner className="size-5" />
        ) : !entries?.length ? (
          <EmptyState title={t("noVersionsYetTitle")} />
        ) : (
          <ol className="divide-border divide-y">
            {entries.map((entry) => (
              <li key={entry.id} className="space-y-2 py-4 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="min-w-0 break-words text-sm font-medium">{entry.title}</p>
                  <time
                    className="text-muted-foreground text-xs tabular-nums"
                    dateTime={entry.createdAt}
                  >
                    {formatEventDate(entry.createdAt, language, "dateTime")}
                  </time>
                </div>
                <p className="text-muted-foreground text-xs">
                  {entry.author || t("editedBySystemLabel")}
                </p>
                {entry.note && <p className="text-xs font-medium">{entry.note}</p>}
                {entry.initial ? (
                  <p className="text-muted-foreground text-xs">{t("initialVersionLabel")}</p>
                ) : entry.changes.length ? (
                  <dl className="space-y-2">
                    {entry.changes.map((change) => (
                      <div
                        key={change.field}
                        className="grid gap-1 text-xs sm:grid-cols-[8rem_1fr]"
                      >
                        <dt className="text-muted-foreground font-medium">{change.field}</dt>
                        <dd className="min-w-0 break-words">
                          <span className="text-muted-foreground line-through">
                            {change.before || "—"}
                          </span>
                          <span aria-hidden="true" className="px-2">
                            →
                          </span>
                          <span>{change.after || "—"}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!entry.restorable}
                  aria-label={t("restoreVersionNamed", {
                    record: recordName,
                    date: formatEventDate(entry.createdAt, language, "dateTime"),
                  })}
                  onClick={() => {
                    setRestoreError(null);
                    idempotencyKey.current = null;
                    setSelected(entry);
                  }}
                >
                  {t("restore")}
                </Button>
              </li>
            ))}
            {onLoadMore && (
              <li className="py-4">
                <Button
                  variant="outline"
                  loading={loadingMore}
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  {t("loadMore")}
                </Button>
              </li>
            )}
          </ol>
        )}
      </SidePanelEditor>
      <AlertModal
        open={selected !== null}
        onOpenChange={(next) => {
          if (!next && !pending) {
            setSelected(null);
            idempotencyKey.current = null;
            setRestoreError(null);
          }
        }}
        title={t("restoreVersionTitle")}
        description={restoreWarning ? `${description} ${restoreWarning}` : description}
        cancelLabel={t("cancel")}
        confirmLabel={t("restore")}
        pending={pending}
        confirmDisabled={!selected?.restorable}
        onConfirm={() => void restore()}
      >
        {restoreError && <ContextualError message={restoreError} />}
      </AlertModal>
    </>
  );
}
