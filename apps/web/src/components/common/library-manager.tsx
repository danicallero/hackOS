"use client";
import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { useDuplicateReview } from "@/hooks/use-duplicate-review";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { MergeRequest, MergeValue } from "@/lib/library-merge";
import { normalizeSearchText } from "@/lib/search-text";
import { expireServerStatePrefix } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { AlertModal } from "./alert-modal";
import { ContextualError } from "./contextual-error";
import { LibraryDuplicates } from "./library-duplicates";
import { ListToolbar } from "./list-toolbar";
import { answersMoveLabel, MergeDialog, MergeSelectionButton } from "./merge-dialog";
import { RowActions } from "./row-actions";
import { SkeletonRegion, SkeletonRows } from "./skeletons";

export function LibraryManager({
  libraryId,
  managePath,
  onDirtyChange,
}: {
  libraryId?: string;
  managePath: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const catalogue = useServerResource(
    ["form-library", libraryId, "manage"],
    (signal) => api.get<{ items: MergeValue[] }>(managePath, { signal }),
    { enabled: Boolean(libraryId) },
  );
  const [query, setQuery] = useState("");
  const [picked, setSelected] = useState<number[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number[] | null>(null);
  const [merging, setMerging] = useState<MergeRequest | null>(null);
  const [renameAttempted, setRenameAttempted] = useState(false);
  useUnsavedChangesGuard(Object.keys(names).length > 0);
  useEffect(() => onDirtyChange?.(Object.keys(names).length > 0), [names, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const items = catalogue.data?.items ?? [];
  const duplicates = useDuplicateReview(managePath, catalogue.data?.items ?? null, refresh, {
    enabled: Boolean(libraryId),
  });
  const selected = picked.filter((id) => items.some((item) => item.id === id));
  // One wait for both, so the suggestions never push values already on screen.
  const reading = catalogue.loading || duplicates.loading;
  const filtered = reading
    ? []
    : items.filter((item) => normalizeSearchText(item.name).includes(normalizeSearchText(query)));
  function refresh() {
    // The pickers of this question read the same library.
    expireServerStatePrefix(["form-library", libraryId ?? ""]);
    void catalogue.reload();
  }
  async function addValue() {
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/form-libraries/${libraryId}/proposals`, { name: query.trim() });
      setQuery("");
      refresh();
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveLibrary")));
    } finally {
      setBusy(false);
    }
  }
  const blank = Object.keys(names).filter((id) => !names[Number(id)]?.trim());
  const isMissing = (id: number) => renameAttempted && blank.includes(String(id));
  function saveNames() {
    if (!blank.length) return void rename();
    setRenameAttempted(true);
    setQuery("");
    // The blank name may be hidden by the search until the next render.
    requestAnimationFrame(() => document.getElementById(`library-name-${blank[0]}`)?.focus());
  }
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      refresh();
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveLibrary")));
    } finally {
      setBusy(false);
    }
  }
  const rename = () =>
    run(async () => {
      await api.post(managePath, {
        renames: Object.entries(names).map(([id, name]) => ({ id: Number(id), name })),
      });
      setNames({});
      setRenameAttempted(false);
    });
  /** Unsaved names of the other values stay in their fields. */
  function forget(ids: readonly number[]) {
    setNames((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(Number(id)))),
    );
    setSelected((current) => current.filter((id) => !ids.includes(id)));
  }
  const remove = (deleteIds: number[]) =>
    run(async () => {
      await api.post(managePath, { deleteIds });
      forget(deleteIds);
      setDeleting(null);
    });
  async function merge(target: MergeValue, sources: readonly MergeValue[]) {
    const sourceIds = sources.map((source) => source.id);
    try {
      await api.post(managePath, { merge: { sourceIds, targetId: target.id } });
      forget(sourceIds);
      setSelected([]);
      if (duplicates.request) duplicates.onMerged(sourceIds);
      toast.success(t("libraryValuesMerged"), { compactTitle: t("mergeAction") });
    } finally {
      refresh();
    }
  }
  if (!libraryId) return <p className="text-sm text-muted-foreground">{t("saveLibraryFirst")}</p>;
  return (
    <section aria-labelledby={`library-title-${libraryId}`} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`library-title-${libraryId}`} className="type-subheading text-balance">
          {t("fieldKindLibrary")}
        </h3>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !Object.keys(names).length}
          onClick={saveNames}
        >
          {t("saveLibrary")}
        </Button>
      </div>
      {error ? (
        <ContextualError message={error} />
      ) : catalogue.error ? (
        <ContextualError
          message={apiErrorText(catalogue.error, t, t("couldNotLoadLibrary"))}
          error={catalogue.error}
          onRetry={catalogue.reload}
        />
      ) : null}
      <ListToolbar
        search={{ label: t("searchLibrary"), value: query, onValueChange: setQuery }}
        selection={{
          count: selected.length,
          onClear: () => setSelected([]),
          actions: (
            <>
              <MergeSelectionButton disabled={busy} onClick={() => setMerging({ ids: selected })} />
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDeleting(selected)}
              >
                <TrashIcon aria-hidden="true" />
                {t("deleteAction")}
              </Button>
            </>
          ),
        }}
      />
      <LibraryDuplicates duplicates={duplicates} listed={catalogue.data !== null} />
      {query.trim() &&
        !items.some((item) => normalizeSearchText(item.name) === normalizeSearchText(query)) && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void addValue()}>
            {t("addLibraryValue", { name: query.trim() })}
          </Button>
        )}
      <div className="relative max-h-80 divide-y divide-border overflow-y-auto border-y">
        <div className="flex items-center gap-3 bg-muted/40 px-3 py-2">
          <Checkbox
            aria-label={t("selectAll")}
            checked={filtered.length > 0 && filtered.every((item) => selected.includes(item.id))}
            disabled={busy}
            onCheckedChange={(checked) =>
              setSelected(
                checked
                  ? [...new Set([...selected, ...filtered.map((item) => item.id)])]
                  : selected.filter((id) => !filtered.some((item) => item.id === id)),
              )
            }
          />
          <span className="text-sm text-muted-foreground">{t("libraryValues")}</span>
        </div>
        {filtered.map((item) => (
          <div key={item.id} className="flex items-center gap-3 px-3 py-2">
            <Checkbox
              aria-label={`${t("librarySelect")}: ${item.name}`}
              checked={selected.includes(item.id)}
              disabled={busy}
              onCheckedChange={(checked) =>
                setSelected(
                  checked ? [...selected, item.id] : selected.filter((id) => id !== item.id),
                )
              }
            />
            <div className="min-w-0 flex-1 space-y-1">
              <Input
                id={`library-name-${item.id}`}
                aria-label={`${t("libraryRename")}: ${item.name}`}
                aria-invalid={isMissing(item.id) || undefined}
                aria-describedby={isMissing(item.id) ? `library-name-${item.id}-error` : undefined}
                value={names[item.id] ?? item.name}
                disabled={busy}
                onChange={(event) => setNames({ ...names, [item.id]: event.target.value })}
              />
              {isMissing(item.id) && (
                <FieldError id={`library-name-${item.id}-error`}>{t("fieldRequired")}</FieldError>
              )}
            </div>
            <span className="type-meta min-w-28 shrink-0 text-right tabular-nums">
              {t("answersCount", { count: item.usage })}
            </span>
            <RowActions
              menuOnly
              menuLabel={t("rowActionsAria", { name: item.name })}
              actions={[
                {
                  id: "merge",
                  label: t("mergeWith"),
                  icon: <ArrowsMergeIcon aria-hidden="true" />,
                  onSelect: () => setMerging({ ids: [item.id] }),
                  disabled: busy,
                },
                {
                  id: "delete",
                  label: t("deleteAction"),
                  icon: <TrashIcon aria-hidden="true" />,
                  onSelect: () => setDeleting([item.id]),
                  destructive: true,
                  disabled: busy,
                },
              ]}
            />
          </div>
        ))}
        {reading && (
          <SkeletonRegion className="px-3">
            <SkeletonRows trailing />
          </SkeletonRegion>
        )}
        {!reading && !filtered.length && (
          <EmptyState
            inline
            art={query ? "search" : "list"}
            title={t(query ? "noResultsLabel" : "libraryNoValues")}
            action={
              query ? (
                <Button variant="outline" onClick={() => setQuery("")}>
                  {t("clearSearch")}
                </Button>
              ) : undefined
            }
          />
        )}
      </div>
      <MergeDialog
        request={duplicates.request ?? merging}
        review={duplicates.review}
        onClose={() => {
          setMerging(null);
          duplicates.close();
        }}
        values={items}
        title={(count) => t("mergeValuesTitle", { count })}
        usageLabel={(item) => t("answersCount", { count: item.usage })}
        moveLabel={(sources, target) => answersMoveLabel(t, sources, target)}
        errorMessage={t("couldNotMergeValues")}
        onMerge={merge}
      />
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteLibraryValuesTitle")}
        description={t("deleteLibraryValuesDescription")}
        confirmLabel={t("deleteLibraryValues")}
        cancelLabel={t("cancel")}
        destructive
        pending={busy}
        onConfirm={() => deleting && void remove(deleting)}
      />
    </section>
  );
}
