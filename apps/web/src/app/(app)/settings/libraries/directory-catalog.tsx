"use client";

// H12

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Column } from "@/components/common/data-table";
import { LibraryDuplicates } from "@/components/common/library-duplicates";
import { answersMoveLabel, MergeDialog } from "@/components/common/merge-dialog";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useHeldList } from "@/hooks/use-held-list";
import { useLibraryList } from "@/hooks/use-library-list";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type { DirectoryDefinition, DirectoryEntry } from "./directory-definitions";
import { useLibraryDelete } from "./library-delete";
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable, libraryNameColumn } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";
import { useLibraryMerge } from "./use-library-merge";

const NAME_MAX_LENGTH = 200;
const schema = z.object({ name: z.string().trim().min(1, "Required").max(NAME_MAX_LENGTH) });
type Values = z.infer<typeof schema>;

export function DirectoryCatalog({ definition }: { definition: DirectoryDefinition }) {
  const { t } = useLocale();
  const { collection, path, copy, inUse, namePlaceholder } = definition;
  const [search, setSearch] = useState("");
  const resourceKey = ["libraries", collection];
  const {
    data,
    loading,
    error: loadError,
    stale,
    staleError,
    refetch: load,
  } = useLibraryList(
    resourceKey,
    async (signal) =>
      (await api.get<Record<string, DirectoryEntry[]>>(path, { signal }))[collection] ?? [],
  );
  const all = data ?? [];
  const entries = useMemo(() => {
    const query = normalizeSearchText(search.trim());
    return query ? all.filter((entry) => normalizeSearchText(entry.name).includes(query)) : all;
  }, [all, search]);
  // H55: renaming an entry out of the search keeps its row.
  const held = useHeldList(entries, (entry) => entry.id, { scope: search, source: all });
  const [creating, setCreating] = useState(false);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: { name: "" },
  });
  function drop(id: number) {
    held.release(id);
    load();
  }
  const merge = useLibraryMerge(
    path,
    data,
    async (targetId, sourceIds) => {
      await api.post(`${path}/${targetId}/merge`, { sourceIds });
      for (const id of sourceIds) held.release(id);
      toast.success(t(copy.merged), { compactTitle: t("mergeAction") });
    },
    load,
  );
  const removal = useLibraryDelete<DirectoryEntry>({
    path,
    title: t(copy.deleteTitle),
    describe: (entry) => t("removeFromDirectoryInline", { name: entry.name }),
    deletedMessage: t(copy.deleted),
    deletedTitle: t(copy.deletedTitle),
    errorMessage: (error) =>
      inUse &&
      error instanceof ApiError &&
      (error.details as { reason?: string } | undefined)?.reason === inUse.reason
        ? t(inUse.message)
        : apiErrorText(error, t, t(copy.couldNotDelete)),
    onDeleted: drop,
  });

  function openCreate() {
    form.reset({ name: "" });
    setCreating(true);
  }

  async function rename(row: DirectoryEntry, name: string) {
    await api.patch(`${path}/${row.id}`, { name });
    writeServerState(
      resourceKey,
      all.map((entry) => (entry.id === row.id ? { ...entry, name } : entry)),
    );
  }

  async function create(values: Values) {
    try {
      await api.post(path, values);
      toast.success(t(copy.added), { compactTitle: t(copy.saveTitle) });
      setCreating(false);
      load();
    } catch (error) {
      toast.error(apiErrorText(error, t, t(copy.couldNotSave)), t(copy.saveTitle));
    }
  }

  const columns: Column<DirectoryEntry>[] = [
    libraryNameColumn(t, {
      maxLength: NAME_MAX_LENGTH,
      errorMessage: t(copy.couldNotSave),
      errorTitle: t(copy.saveTitle),
      onRename: rename,
    }),
    {
      id: "usage",
      header: t("answersLabel"),
      sortValue: (row) => row.usage,
      align: "right",
      width: "w-24",
      cell: (row) => row.usage,
    },
  ];

  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice error={staleError} onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t(copy.search)}
        count={held.items.length}
        add={{ label: t(copy.add), onClick: openCreate }}
        selection={merge.toolbar}
      />
      <LibraryDuplicates duplicates={merge.duplicates} listed={!loading && !loadError} />

      <Form {...form}>
        <LibraryTable
          label={t(copy.list)}
          columns={columns}
          selection={merge.table}
          entries={held.items}
          getName={(row) => row.name}
          loading={loading || merge.duplicates.loading}
          search={search}
          onClearSearch={() => setSearch("")}
          error={loadError}
          errorTitle={t("couldNotLoadDirectory")}
          onRetry={() => load()}
          emptyTitle={t(copy.empty)}
          appendRow={
            creating ? (
              <TableDraftRow
                onSave={() => void form.handleSubmit(create)()}
                onCancel={() => setCreating(false)}
                saving={form.formState.isSubmitting}
              >
                <TableDraftCell />
                <TableDraftCell>
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            aria-label={t("name")}
                            autoFocus
                            maxLength={NAME_MAX_LENGTH}
                            placeholder={namePlaceholder && t(namePlaceholder)}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </TableDraftCell>
                <TableDraftCell />
              </TableDraftRow>
            ) : (
              <TableAddRow
                label={t(copy.add)}
                colSpan={4}
                empty={held.items.length === 0}
                onClick={openCreate}
              />
            )
          }
          rowActions={(row) =>
            libraryRowActions(t, {
              onMerge: () => merge.open([row.id]),
              onDelete: () => removal.request(row),
            })
          }
        />
      </Form>

      {removal.dialog}
      <MergeDialog
        {...merge.dialog}
        title={(count) => t(copy.mergeTitle, { count })}
        usageLabel={(entry) => t("answersCount", { count: entry.usage })}
        moveLabel={(sources, target) => answersMoveLabel(t, sources, target)}
        errorMessage={t(copy.couldNotMerge)}
      />
    </div>
  );
}
