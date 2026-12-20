"use client";

// The directories behind the application autocompletes (H12). There is no admin
// GET: they are listed through the public search endpoint and curated here.

import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/csr/GraduationCap";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Column } from "@/components/common/data-table";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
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

const FORM_ID = "directory-entry-form";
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
  const [creating, setCreating] = useState(false);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: { name: "" },
  });
  const merge = useDirectoryMerge(definition, () => load());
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
    onDeleted: () => load(),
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
        count={entries.length}
      />

      <LibraryTable
        add={{ label: t(copy.add), onClick: openCreate }}
        columns={columns}
        entries={entries}
        getName={(row) => row.name}
        loading={loading}
        search={search}
        onClearSearch={() => setSearch("")}
        error={loadError}
        onRetry={() => load()}
        emptyTitle={t(copy.empty)}
        rowActions={(row) =>
          libraryRowActions(t, {
            merge: { label: t(copy.merge), onSelect: () => merge.open(row) },
            onDelete: () => removal.request(row),
          })
        }
      />

      <SidePanelEditor
        open={creating}
        onOpenChange={setCreating}
        icon={GraduationCapIcon}
        title={t(copy.newTitle)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={FORM_ID} pending={form.formState.isSubmitting}>
              {t(copy.add)}
            </SubmitButton>
          </>
        }
      >
        <Form {...form}>
          <form id={FORM_ID} onSubmit={form.handleSubmit(create)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("name")}</FormLabel>
                  <FormControl>
                    <Input
                      maxLength={NAME_MAX_LENGTH}
                      placeholder={namePlaceholder && t(namePlaceholder)}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
      </SidePanelEditor>

      {removal.dialog}
      {merge.dialog}
    </div>
  );
}
