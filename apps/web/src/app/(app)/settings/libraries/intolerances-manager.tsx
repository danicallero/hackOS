"use client";

// Food-intolerance dictionary manager (H12/H25), rendered inside the Libraries
// page's tab. Admins maintain the shared, i18n catalog used by the
// registration/profile pickers and the application dietary field. There is no
// admin GET — we list via the public endpoint — and mutate via the guarded
// POST/PATCH/DELETE /api/food-intolerances (capability INTOLERANCES_MANAGE).

import { zodResolver } from "@hookform/resolvers/zod";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Column } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { SubmitButton } from "@/components/common/submit-button";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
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
import { FOOD_INTOLERANCES_KEY, fetchFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useHeldList } from "@/hooks/use-held-list";
import { useLibraryList } from "@/hooks/use-library-list";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { pickText, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import type { Intolerance } from "@/lib/types";
import { useLibraryDelete } from "./library-delete";
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";

const FORM_ID = "intolerance-form";

// i18nTextSchema requires all three locales for a label. Descriptions are
// optional but all-or-nothing: the API rejects a partial {en,es,gl}.
const schema = z
  .object({
    label: z.object({
      en: z.string().min(1, "Required").max(200),
      es: z.string().min(1, "Required").max(200),
      gl: z.string().min(1, "Required").max(200),
    }),
    description: z.object({
      en: z.string().max(1000),
      es: z.string().max(1000),
      gl: z.string().max(1000),
    }),
  })
  .superRefine((v, ctx) => {
    const d = v.description;
    const filled = [d.en, d.es, d.gl].filter((s) => s.trim().length > 0).length;
    if (filled > 0 && filled < 3) {
      for (const k of ["en", "es", "gl"] as const) {
        if (!d[k].trim()) {
          ctx.addIssue({
            code: "custom",
            message: "Fill every locale or leave the description blank",
            path: ["description", k],
          });
        }
      }
    }
  });

type Values = z.infer<typeof schema>;

const EMPTY: Values = {
  label: { en: "", es: "", gl: "" },
  description: { en: "", es: "", gl: "" },
};

export function filterIntolerancesBySearch(entries: Intolerance[], search: string): Intolerance[] {
  const query = normalizeSearchText(search);
  return entries.filter((row) =>
    normalizeSearchText(`${pickText(row.label, "es")} ${row.label.en} ${row.label.gl}`).includes(
      query,
    ),
  );
}

function OtherLabels({ row }: { row: Intolerance }) {
  return (
    <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
      <span>EN {row.label.en}</span>
      <span>GL {row.label.gl}</span>
    </p>
  );
}

export function IntolerancesManager() {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const {
    data,
    loading,
    errorMessage: loadError,
    stale,
    refetch: load,
  } = useLibraryList(
    FOOD_INTOLERANCES_KEY,
    (signal) => fetchFoodIntolerances(signal, "no-cache"),
    "couldNotLoadDictionary",
  );
  const entries = data ?? [];
  // `null` => closed; a partial with no id => create; with id => edit.
  const [editing, setEditing] = useState<Intolerance | null | undefined>(undefined);
  const removal = useLibraryDelete<Intolerance>({
    path: "/api/food-intolerances",
    title: t("deleteIntoleranceTitle"),
    describe: (row) => t("removeFromDictionaryInline", { label: pickText(row.label, "es") }),
    deletedMessage: t("intoleranceDeleted"),
    deletedTitle: t("toastDeleteDietaryNeed"),
    errorMessage: (error) => apiErrorText(error, t, t("couldNotDeleteEntry")),
    onDeleted: () => load(),
  });

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });
  const { reset } = form;

  // Prime the form whenever the create/edit modal opens.
  const isMobile = useIsMobile();
  // A new entry is written in the table itself; phones have no room for that row.
  const inRow = editing === null && !isMobile;
  const formOpen = editing !== undefined && !inRow;

  useEffect(() => {
    if (editing === undefined) return;
    if (editing === null) {
      reset(EMPTY);
    } else {
      reset({
        label: { ...editing.label },
        description: editing.description ? { ...editing.description } : { en: "", es: "", gl: "" },
      });
    }
  }, [editing, reset]);

  async function onSubmit(values: Values) {
    const d = values.description;
    const anyDesc = [d.en, d.es, d.gl].some((s) => s.trim().length > 0);
    const payload = {
      label: {
        en: values.label.en.trim(),
        es: values.label.es.trim(),
        gl: values.label.gl.trim(),
      },
      // Send null (not a partial) when blank — the schema requires all three otherwise.
      description: anyDesc ? { en: d.en.trim(), es: d.es.trim(), gl: d.gl.trim() } : null,
    };
    try {
      if (editing) {
        await api.patch<Intolerance>(`/api/food-intolerances/${editing.id}`, payload);
        toast.success(t("intoleranceUpdated"), { compactTitle: t("toastSaveDietaryNeed") });
      } else {
        await api.post<Intolerance>("/api/food-intolerances", payload);
        toast.success(t("intoleranceAdded"), { compactTitle: t("toastSaveDietaryNeed") });
      }
      setEditing(undefined);
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveEntry")), t("toastSaveDietaryNeed"));
    }
  }

  const columns: Column<Intolerance>[] = [
    {
      id: "label",
      header: t("labelField"),
      sortValue: (row) => pickText(row.label, "es").toLowerCase(),
      cell: (row) => (
        <div>
          <p className="font-medium">{pickText(row.label, "es")}</p>
          <OtherLabels row={row} />
        </div>
      ),
    },
    {
      id: "description",
      header: t("descriptionLabel"),
      className: "text-muted-foreground whitespace-normal",
      cell: (row) => (row.description ? pickText(row.description, "es") : "—"),
    },
  ];

  const menuActions = (row: Intolerance) =>
    libraryRowActions(t, { onDelete: () => removal.request(row) });
  const held = useHeldList(filterIntolerancesBySearch(entries, search), (row) => row.id, {
    scope: search,
    source: entries,
  });
  const filteredEntries = held.items;

  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t("searchIntolerances")}
        count={filteredEntries.length}
        add={{ label: t("addIntolerance"), onClick: () => setEditing(null) }}
      />
      <Form {...form}>
        <LibraryTable
          columns={columns}
          entries={filteredEntries}
          getName={(row) => pickText(row.label, "es")}
          loading={loading}
          search={search}
          onClearSearch={() => setSearch("")}
          error={loadError}
          onRetry={() => load()}
          emptyTitle={t("noIntolerancesYetTitle")}
          onEdit={setEditing}
          rowActions={menuActions}
          appendRow={
            inRow ? (
              <TableDraftRow
                onSave={() => void form.handleSubmit(onSubmit)()}
                onCancel={() => setEditing(undefined)}
                saving={form.formState.isSubmitting}
              >
                {(["label", "description"] as const).map((column) => (
                  <TableDraftCell key={column} className="space-y-1 align-top">
                    {(["es", "en", "gl"] as const).map((loc) => (
                      <FormField
                        key={loc}
                        control={form.control}
                        name={`${column}.${loc}` as const}
                        render={({ field }) => {
                          const name = `${t(column === "label" ? "labelField" : "descriptionOptionalLabel")} (${loc})`;
                          return (
                            <FormItem>
                              <FormControl>
                                <Input
                                  {...field}
                                  aria-label={name}
                                  placeholder={name}
                                  autoFocus={column === "label" && loc === "es"}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />
                    ))}
                  </TableDraftCell>
                ))}
              </TableDraftRow>
            ) : (
              <TableAddRow
                label={t("addIntolerance")}
                colSpan={3}
                empty={filteredEntries.length === 0}
                onClick={() => setEditing(null)}
              />
            )
          }
          renderMobileRow={(row) => (
            <MobileRow
              title={pickText(row.label, "es")}
              name={pickText(row.label, "es")}
              actions={[
                {
                  id: "edit",
                  label: t("edit"),
                  icon: <PencilIcon aria-hidden="true" />,
                  onSelect: () => setEditing(row),
                },
                ...menuActions(row),
              ]}
            >
              <OtherLabels row={row} />
              {row.description && <p className="w-full">{pickText(row.description, "es")}</p>}
            </MobileRow>
          )}
        />
      </Form>

      <SidePanelEditor
        open={formOpen}
        onOpenChange={(o) => !o && setEditing(undefined)}
        icon={ForkKnifeIcon}
        title={editing ? t("editIntoleranceTitle") : t("newIntoleranceTitle")}
        description={t("provideLabelEveryLocaleDesc")}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setEditing(undefined)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={FORM_ID} pending={form.formState.isSubmitting}>
              {editing ? t("saveChanges") : t("addIntolerance")}
            </SubmitButton>
          </>
        }
      >
        <Form {...form}>
          <form
            id={FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-(--page-section-gap)"
          >
            {(["label", "description"] as const).map((field) => (
              <div key={field} className="space-y-3">
                <p className="type-label">
                  {t(field === "label" ? "labelField" : "descriptionOptionalLabel")}
                </p>
                {(["es", "en", "gl"] as const).map((loc) => (
                  <FormField
                    key={loc}
                    control={form.control}
                    name={`${field}.${loc}` as const}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground text-xs">{loc}</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
              </div>
            ))}
          </form>
        </Form>
      </SidePanelEditor>
      {removal.dialog}
    </div>
  );
}
