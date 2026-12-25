"use client";

import { useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import type { Column } from "@/components/common/data-table";
import { LibraryDuplicates } from "@/components/common/library-duplicates";
import { MergeDialog } from "@/components/common/merge-dialog";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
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
import { useLibraryMerge } from "./use-library-merge";

interface Area {
  id: number;
  name: string;
  helpers: number;
  requests: number;
  usage: number;
}

const RESOURCE_KEY = ["libraries", "categories"];
const NAME_MAX_LENGTH = 60;

/** H61: an area in use is merged rather than deleted. */
export function CategoryManager() {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const {
    data,
    loading,
    error,
    stale,
    staleError,
    refetch: load,
  } = useLibraryList(RESOURCE_KEY, async (signal) =>
    (
      await api.get<{ topics: Omit<Area, "usage">[] }>("/api/helpdesk/topics/manage", { signal })
    ).topics.map((topic): Area => ({ ...topic, usage: topic.helpers + topic.requests })),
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
  const toastTitle = t("toastCategories");

  async function run(action: () => Promise<unknown>, success: string, failure: string) {
    setSaving(true);
    try {
      await action();
      expireServerStatePrefix(["helpdesk", "topics"]);
      toast.success(success, { compactTitle: toastTitle });
      void load();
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
  const merge = useLibraryMerge(
    "/api/helpdesk/topics",
    data,
    async (targetId, sourceIds) => {
      await api.post(`/api/helpdesk/topics/${targetId}/merge`, { sourceIds });
      expireServerStatePrefix(["helpdesk", "topics"]);
      toast.success(t("categoriesMerged"), { compactTitle: toastTitle });
    },
    load,
  );
  const amounts = (helpers: number, requests: number) => ({
    helpers: t("categoryHelpers", { count: helpers }),
    requests: t("categoryRequests", { count: requests }),
  });
  const usage = (row: Area) => t("categoryUsage", amounts(row.helpers, row.requests));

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
      sortValue: (row) => row.usage,
      width: "w-[40%]",
      className: "text-muted-foreground whitespace-normal tabular-nums",
      cell: usage,
    },
  ];
  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice error={staleError} onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t("searchCategoriesPlaceholder")}
        count={held.items.length}
        selection={merge.toolbar}
      />
      <LibraryDuplicates duplicates={merge.duplicates} listed={!loading && !error} />
      <LibraryTable
        label={t("categoriesTab")}
        columns={columns}
        selection={merge.table}
        entries={held.items}
        getName={(row) => row.name}
        loading={loading || merge.duplicates.loading}
        search={search}
        onClearSearch={() => setSearch("")}
        error={error}
        errorTitle={t("couldNotLoadCategories")}
        onRetry={() => load()}
        emptyTitle={t("noCategoriesYetTitle")}
        rowActions={(row) =>
          libraryRowActions(t, {
            onMerge: () => merge.open([row.id]),
            onDelete: row.usage === 0 ? () => setDeleting(row) : undefined,
          })
        }
      />
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteCategoryTitle", { name: deleting?.name ?? "" })}
        description={t("deleteCategoryDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteAction")}
        destructive
        pending={saving}
        onConfirm={remove}
      />
      <MergeDialog
        {...merge.dialog}
        title={(count) => t("mergeCategoriesTitle", { count })}
        usageLabel={usage}
        moveLabel={(sources, target) => {
          const helpers = sources.reduce((sum, area) => sum + area.helpers, 0);
          const requests = sources.reduce((sum, area) => sum + area.requests, 0);
          return helpers + requests === 0
            ? t("mergeNothingMoves")
            : t("mergeCategoriesMove", { ...amounts(helpers, requests), name: target.name });
        }}
        errorMessage={t("couldNotSaveCategory")}
      />
    </div>
  );
}
