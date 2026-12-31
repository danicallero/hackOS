"use client";

import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { InlineConfirm } from "@/components/common/inline-confirm";
import { LoadFailure } from "@/components/common/load-failure";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

interface VersionHistoryChange {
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
  error?: unknown;
  onRetry?: () => Promise<unknown>;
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
      icon={ClockCounterClockwiseIcon}
      open={open}
      onOpenChange={(next) => {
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
      pending={pending}
      title={t("versionHistory")}
      description={restoreWarning}
      trigger={trigger}
      size="wide"
    >
      {error ? (
        <LoadFailure title={t("couldNotLoadVersions")} error={error} onRetry={onRetry} />
      ) : loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={3} meta trailing />
        </SkeletonRegion>
      ) : !entries?.length ? (
        <EmptyState art="clock" title={t("noVersionsYetTitle")} />
      ) : (
        <ol className="divide-border divide-y">
          {entries.map((entry) => (
            <li key={entry.id} className="space-y-2 py-4 first:pt-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="min-w-0 break-words type-label">{entry.title}</p>
                <time className="type-meta tabular-nums" dateTime={entry.createdAt}>
                  {formatEventDate(entry.createdAt, language, "dateTime")}
                </time>
              </div>
              <p className="type-meta">{entry.author || t("editedBySystemLabel")}</p>
              {entry.note && <p className="type-label">{entry.note}</p>}
              {entry.initial ? (
                <p className="type-meta">{t("initialVersionLabel")}</p>
              ) : entry.changes.length ? (
                <dl className="space-y-2">
                  {entry.changes.map((change) => (
                    <div key={change.field} className="grid gap-1 text-xs sm:grid-cols-[8rem_1fr]">
                      <dt className="text-muted-foreground font-medium">{change.field}</dt>
                      <dd className="min-w-0 break-words">
                        <span className="text-muted-foreground line-through">
                          {change.before || t("notSet")}
                        </span>
                        <span aria-hidden="true" className="px-2">
                          →
                        </span>
                        <span>{change.after || t("notSet")}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {selected?.id === entry.id ? (
                <div className="space-y-3 pt-2">
                  <InlineConfirm
                    title={t("restoreVersionTitle")}
                    description={description}
                    cancelLabel={t("cancel")}
                    confirmLabel={t("restoreVersion")}
                    pending={pending}
                    onCancel={cancelRestore}
                    onConfirm={() => void restore()}
                  />
                  {restoreError && <ContextualError message={restoreError} />}
                </div>
              ) : (
                <div className="pt-2">
                  <Button
                    ref={(node) => {
                      if (node) restoreButtons.current.set(entry.id, node);
                      else restoreButtons.current.delete(entry.id);
                    }}
                    type="button"
                    variant="outline"
                    // H74: one confirmation at a time, the other entries wait until it is answered.
                    disabled={!entry.restorable || selected !== null}
                    onClick={() => {
                      setRestoreError(null);
                      idempotencyKey.current = null;
                      setSelected(entry);
                    }}
                  >
                    {t("restoreVersion")}
                    <span className="sr-only">
                      {" "}
                      {recordName}, {formatEventDate(entry.createdAt, language, "dateTime")}
                    </span>
                  </Button>
                </div>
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
