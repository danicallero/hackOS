"use client";

// H12: there is no admin GET; entries are listed through the public search endpoint.

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Column } from "@/components/common/data-table";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useHeldList } from "@/hooks/use-held-list";
import { useLibraryList } from "@/hooks/use-library-list";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type { DirectoryDefinition, DirectoryEntry } from "./directory-definitions";
import { useDirectoryMerge } from "./directory-merge";
import { useLibraryDelete } from "./library-delete";
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable, libraryNameColumn } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";

const NAME_MAX_LENGTH = 200;
const schema = z.object({ name: z.string().trim().min(1, "Required").max(NAME_MAX_LENGTH) });
type Values = z.infer<typeof schema>;

export function DirectoryCatalog({ definition }: { definition: DirectoryDefinition }) {
  const { t } = useLocale();
  const { collection, path, copy, inUse, namePlaceholder } = definition;
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), 250);
  const resourceKey = ["libraries", collection, query];
  const {
    data,
    loading,
    errorMessage: loadError,
    stale,
    refetch: load,
  } = useLibraryList(
    resourceKey,
    async (signal) =>
      (
        await api.get<Record<string, DirectoryEntry[]>>(`/api/public/${collection}`, {
          query: { q: query || undefined },
          cache: "no-cache",
          signal,
        })
      )[collection] ?? [],
    "couldNotLoadDirectory",
  );
  const entries = data ?? [];
  // H55: the search runs on the server, so a renamed row is held by hand.
  const held = useHeldList(entries, (entry) => entry.id, { scope: query });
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
  const merge = useDirectoryMerge(definition, drop);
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
      entries.map((entry) => (entry.id === row.id ? { ...entry, name } : entry)),
    );
    held.hold({ ...row, name });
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
  ];

  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t(copy.search)}
        count={held.items.length}
        add={{ label: t(copy.add), onClick: openCreate }}
      />

      <Form {...form}>
        <LibraryTable
          label={t(copy.list)}
          columns={columns}
          entries={held.items}
          getName={(row) => row.name}
          loading={loading}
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
              </TableDraftRow>
            ) : (
              <TableAddRow
                label={t(copy.add)}
                colSpan={2}
                empty={held.items.length === 0}
                onClick={openCreate}
              />
            )
          }
          rowActions={(row) =>
            libraryRowActions(t, {
              merge: { label: t(copy.merge), onSelect: () => merge.open(row) },
              onDelete: () => removal.request(row),
            })
          }
        />
      </Form>

      {removal.dialog}
      {merge.dialog}
    </div>
  );
}
