"use client";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { AlertModal } from "./alert-modal";
import { ContextualError } from "./contextual-error";
import type { LibraryValue } from "./library-picker";
import { SearchField } from "./search-field";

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
    ["form-library", libraryId],
    (signal) => api.get<{ items: LibraryValue[] }>(`/api/form-libraries/${libraryId}`, { signal }),
    { enabled: Boolean(libraryId) },
  );
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renameAttempted, setRenameAttempted] = useState(false);
  const [mergeAttempted, setMergeAttempted] = useState(false);
  useUnsavedChangesGuard(Object.keys(names).length > 0);
  useEffect(() => onDirtyChange?.(Object.keys(names).length > 0), [names, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const items = catalogue.data?.items ?? [];
  const filtered = items.filter((item) =>
    normalizeSearchText(item.name).includes(normalizeSearchText(query)),
  );
  async function addValue() {
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/form-libraries/${libraryId}/proposals`, { name: query.trim() });
      setQuery("");
      catalogue.reload();
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveLibrary")));
    } finally {
      setBusy(false);
    }
  }
  const blank = Object.keys(names).filter((id) => !names[Number(id)]?.trim());
  const mergeProblem = !target
    ? t("mergeLibraryTargetMissing")
    : selected.every((id) => String(id) === target)
      ? t("mergeLibrarySourceMissing")
      : null;
  const isMissing = (id: number) => renameAttempted && blank.includes(String(id));
  function saveNames() {
    if (!blank.length) return void save("rename");
    setRenameAttempted(true);
    setQuery("");
    // The blank name may be hidden by the search until the next render.
    requestAnimationFrame(() => document.getElementById(`library-name-${blank[0]}`)?.focus());
  }
  const showMergeProblem = mergeAttempted && mergeProblem !== null;
  function merge() {
    if (!mergeProblem) return void save("merge");
    setMergeAttempted(true);
    document.getElementById(`merge-library-${libraryId}`)?.focus();
  }
  async function save(action: "rename" | "delete" | "merge") {
    setBusy(true);
    setError(null);
    try {
      await api.post(managePath, {
        renames: Object.entries(names).map(([id, name]) => ({ id: Number(id), name })),
        deleteIds: action === "delete" ? selected : [],
        ...(action === "merge"
          ? {
              merge: {
                sourceIds: selected.filter((id) => String(id) !== target),
                targetId: Number(target),
              },
            }
          : {}),
      });
      setNames({});
      setSelected([]);
      setTarget("");
      setRenameAttempted(false);
      setMergeAttempted(false);
      setDeleting(false);
      catalogue.reload();
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveLibrary")));
    } finally {
      setBusy(false);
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
      <SearchField label={t("searchLibrary")} value={query} onValueChange={setQuery} />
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
          </div>
        ))}
        {!filtered.length && (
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
      {selected.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-sm tabular-nums">
              {t("librarySelected", { count: selected.length })}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleting(true)}
            >
              {t("deleteLibraryValues")}
            </Button>
          </div>
          <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Label htmlFor={`merge-library-${libraryId}`} required>
                {t("mergeLibraryInto")}
              </Label>
              <Select value={target} onValueChange={setTarget} disabled={busy}>
                <SelectTrigger
                  id={`merge-library-${libraryId}`}
                  aria-required
                  className="w-full"
                  aria-invalid={showMergeProblem || undefined}
                  aria-describedby={
                    showMergeProblem ? `merge-library-${libraryId}-error` : undefined
                  }
                >
                  <SelectValue placeholder={t("selectPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {showMergeProblem && (
              <FieldError
                id={`merge-library-${libraryId}-error`}
                className="sm:order-last sm:col-span-2"
              >
                {mergeProblem}
              </FieldError>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={merge}>
              {t("mergeLibraryValues")}
            </Button>
          </div>
        </div>
      )}
      <AlertModal
        open={deleting}
        onOpenChange={setDeleting}
        title={t("deleteLibraryValuesTitle")}
        description={t("deleteLibraryValuesDescription")}
        confirmLabel={t("deleteLibraryValues")}
        cancelLabel={t("cancel")}
        destructive
        pending={busy}
        onConfirm={() => void save("delete")}
      />
    </section>
  );
}
