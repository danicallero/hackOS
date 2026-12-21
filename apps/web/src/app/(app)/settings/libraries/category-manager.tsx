"use client";

import { useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import type { Column } from "@/components/common/data-table";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHeldList } from "@/hooks/use-held-list";
import { useLibraryList } from "@/hooks/use-library-list";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { expireServerStatePrefix, writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable, libraryNameColumn } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";

interface Area {
  id: number;
  name: string;
  helpers: number;
  requests: number;
}

const RESOURCE_KEY = ["libraries", "categories"];
const NAME_MAX_LENGTH = 60;

/**
 * Categories (H61): the one catalog behind a mentor's areas and the help
 * desk's topics. Helpers add areas from their own profile; staff with
 * `helpdesk:manage` rename and merge duplicates here and delete an area nobody
 * uses (one in use is merged into another instead).
 */
export function CategoryManager() {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const {
    data,
    loading,
    errorMessage: error,
    stale,
    refetch: load,
  } = useLibraryList(
    RESOURCE_KEY,
    async (signal) =>
      (await api.get<{ topics: Area[] }>("/api/helpdesk/topics/manage", { signal })).topics,
    "couldNotLoadCategories",
  );
  const all = data ?? [];
  const entries = useMemo(() => {
    const query = normalizeSearchText(search.trim());
    return query ? all.filter((area) => normalizeSearchText(area.name).includes(query)) : all;
  }, [all, search]);
  // H55: renaming a category out of the search keeps its row.
  const held = useHeldList(entries, (area) => area.id, { scope: search, source: all });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Area | null>(null);
  const [merging, setMerging] = useState<Area | null>(null);
  const [target, setTarget] = useState("");
  const toastTitle = t("toastCategories");

  async function run(action: () => Promise<unknown>, success: string, failure: string) {
    setSaving(true);
    try {
      await action();
      expireServerStatePrefix(["helpdesk", "topics"]);
      toast.success(success, { compactTitle: toastTitle });
      load();
      return true;
    } catch (cause) {
      toast.error(apiErrorText(cause, t, failure), toastTitle);
      return false;
    } finally {
      setSaving(false);
    }
  }
  async function rename(row: Area, name: string) {
    await api.patch(`/api/helpdesk/topics/${row.id}`, { name });
    expireServerStatePrefix(["helpdesk", "topics"]);
    writeServerState(
      RESOURCE_KEY,
      all.map((area) => (area.id === row.id ? { ...area, name } : area)),
    );
  }
  async function remove() {
    if (!deleting) return;
    if (
      await run(
        () => api.delete(`/api/helpdesk/topics/${deleting.id}`),
        t("categoryDeleted"),
        t("couldNotSaveCategory"),
      )
    )
      setDeleting(null);
  }
  async function merge() {
    if (!merging || !target) return;
    const done = await run(
      () => api.post(`/api/helpdesk/topics/${merging.id}/merge`, { targetId: Number(target) }),
      t("categoriesMerged"),
      t("couldNotSaveCategory"),
    );
    if (done) {
      setMerging(null);
      setTarget("");
    }
  }

  const columns: Column<Area>[] = [
    libraryNameColumn(t, {
      maxLength: NAME_MAX_LENGTH,
      errorMessage: t("couldNotSaveCategory"),
      errorTitle: toastTitle,
      onRename: rename,
    }),
    {
      id: "usage",
      header: t("categoryUsageColumn"),
      sortValue: (row) => row.helpers + row.requests,
      width: "w-[40%]",
      className: "text-muted-foreground whitespace-normal tabular-nums",
      cell: (row) => t("categoryUsage", { helpers: row.helpers, requests: row.requests }),
    },
  ];
  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t("searchCategoriesPlaceholder")}
        count={held.items.length}
      />
      <LibraryTable
        columns={columns}
        entries={held.items}
        getName={(row) => row.name}
        loading={loading}
        search={search}
        onClearSearch={() => setSearch("")}
        error={error}
        onRetry={() => load()}
        emptyTitle={t("noCategoriesYetTitle")}
        rowActions={(row) =>
          libraryRowActions(t, {
            merge: {
              label: t("mergeCategory"),
              onSelect: () => {
                setMerging(row);
                setTarget("");
              },
            },
            onDelete: row.helpers + row.requests === 0 ? () => setDeleting(row) : undefined,
          })
        }
      />
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteCategoryTitle")}
        description={deleting ? t("deleteCategoryDesc", { name: deleting.name }) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteAction")}
        destructive
        pending={saving}
        onConfirm={remove}
      />
      <AlertModal
        open={merging !== null}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setMerging(null);
            setTarget("");
          }
        }}
        title={t("mergeCategory")}
        description={merging ? t("mergeCategoryDesc", { name: merging.name }) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("mergeCategory")}
        destructive
        pending={saving}
        onConfirm={merge}
      >
        <div className="space-y-2">
          <Label htmlFor="category-target">{t("categoryToKeep")}</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="category-target" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {all
                .filter((area) => area.id !== merging?.id)
                .map((area) => (
                  <SelectItem key={area.id} value={String(area.id)}>
                    {area.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      </AlertModal>
    </div>
  );
}
