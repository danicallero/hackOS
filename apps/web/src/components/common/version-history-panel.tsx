"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<VersionHistoryEntry | null>(null);
  const [pending, setPending] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const restoreButtons = useRef(new Map<number, HTMLButtonElement>());
  // The sheet can call its Escape handler with an earlier render's closure, so it reads the confirmation here.
  const confirming = useRef({ selected, pending });
  confirming.current = { selected, pending };

  // The confirmation replaces the entry's Restore button, so focus goes back to it once it returns.
  function closeConfirm() {
    const { selected } = confirming.current;
    if (!selected) return;
    const { id } = selected;
    flushSync(() => {
      setSelected(null);
      setRestoreError(null);
      setPending(false);
    });
    idempotencyKey.current = null;
    restoreButtons.current.get(id)?.focus();
  }

  function cancelRestore() {
    if (!confirming.current.pending) closeConfirm();
  }

  async function restore() {
    if (!selected) return;
    setPending(true);
    setRestoreError(null);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      await onRestore(selected, idempotencyKey.current);
      closeConfirm();
    } catch (reason) {
      setRestoreError(reason instanceof Error ? reason.message : t("couldNotRestoreVersion"));
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) {
          setSelected(null);
          idempotencyKey.current = null;
          setRestoreError(null);
        }
      }}
      onEscapeKeyDown={(event) => {
        if (!confirming.current.selected) return;
        event.preventDefault();
        cancelRestore();
      }}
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
        <EmptyState art="history" title={t("noVersionsYetTitle")} />
      ) : (
        <ol className="divide-border divide-y">
          {entries.map((entry) => (
            <li key={entry.id} className="space-y-2 py-4 first:pt-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="min-w-0 break-words type-label">{entry.title}</p>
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
                    <div key={change.field} className="grid gap-1 text-xs sm:grid-cols-[8rem_1fr]">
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
              {selected?.id === entry.id ? (
                <RestoreConfirm
                  warning={restoreWarning}
                  error={restoreError}
                  pending={pending}
                  restorable={entry.restorable}
                  onCancel={cancelRestore}
                  onConfirm={() => void restore()}
                />
              ) : (
                <Button
                  ref={(node) => {
                    if (node) restoreButtons.current.set(entry.id, node);
                    else restoreButtons.current.delete(entry.id);
                  }}
                  type="button"
                  variant="outline"
                  disabled={!entry.restorable || pending}
                  onClick={() => {
                    setRestoreError(null);
                    idempotencyKey.current = null;
                    setSelected(entry);
                  }}
                >
                  {t("restore")}
                  <span className="sr-only">
                    {" "}
                    {recordName}, {formatEventDate(entry.createdAt, language, "dateTime")}
                  </span>
                </Button>
              )}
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
  );
}

/** H74: the confirmation stays in the entry it restores, inside the panel, never a second dialog. */
function RestoreConfirm({
  warning,
  error,
  pending,
  restorable,
  onCancel,
  onConfirm,
}: {
  warning?: string;
  error: string | null;
  pending: boolean;
  restorable: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <fieldset className="min-w-0 rounded-control border border-border/60 p-3">
      <legend className="float-left mb-3 w-full type-label">{t("restoreVersionTitle")}</legend>
      <div className="clear-both space-y-3">
        {warning && <p className="text-muted-foreground text-xs">{warning}</p>}
        {error && <ContextualError message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            ref={cancel}
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
          <Button type="button" loading={pending} disabled={!restorable} onClick={onConfirm}>
            {t("restore")}
          </Button>
        </div>
      </div>
    </fieldset>
  );
}
