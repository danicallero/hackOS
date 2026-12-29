"use client";

// H12, H25: there is no admin GET; listed through the public endpoint.

import { zodResolver } from "@hookform/resolvers/zod";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useEffect, useState } from "react";
import { z } from "zod";
import type { Column } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { SubmitButton } from "@/components/common/submit-button";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { TranslateButton } from "@/components/common/translation-review";
import { FieldError } from "@/components/ui/field-error";
import { Form, FormField, FormItem } from "@/components/ui/form";
import { useAppForm } from "@/hooks/use-app-form";
import { FOOD_INTOLERANCES_KEY, fetchFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useHeldList } from "@/hooks/use-held-list";
import { useLibraryList } from "@/hooks/use-library-list";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { pickText, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";
import type { Intolerance } from "@/lib/types";
import { useLibraryDelete } from "./library-delete";
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";

const FORM_ID = "intolerance-form";

// Descriptions are all-or-nothing: the API rejects a partial {en,es,gl}.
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
    <p className="flex flex-wrap gap-x-3 type-meta">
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
    error: loadError,
    stale,
    staleError,
    refetch: load,
  } = useLibraryList(FOOD_INTOLERANCES_KEY, (signal) => fetchFoodIntolerances(signal, "no-cache"));
  const entries = data ?? [];
  // `null`: create; with id: edit; undefined: closed.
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

  const form = useAppForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });
  const { reset } = form;

  const isMobile = useIsMobile();
  // Phones have no room for the in-table create row.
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
      void load();
    } catch (err) {
      form.setError("root.save", { message: apiErrorText(err, t, t("couldNotSaveEntry")) });
    }
  }

  const saveError = form.formState.errors.root?.save?.message;

  const columns: Column<Intolerance>[] = [
    {
      id: "label",
      header: t("labelField"),
      sortValue: (row) => pickText(row.label, "es").toLowerCase(),
      cell: (row) => (
        <div>
          <p className="type-row-title">{pickText(row.label, "es")}</p>
          <OtherLabels row={row} />
        </div>
      ),
    },
    {
      id: "description",
      header: t("descriptionLabel"),
      className: "text-muted-foreground whitespace-normal",
      cell: (row) => (row.description ? pickText(row.description, "es") : null),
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
      {stale && <StaleDataNotice error={staleError} onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t("searchIntolerances")}
        count={filteredEntries.length}
        add={
          filteredEntries.length > 0
            ? { label: t("addIntolerance"), onClick: () => setEditing(null) }
            : undefined
        }
      />
      <Form {...form}>
        <LibraryTable
          label={t("foodIntolerances")}
          columns={columns}
          entries={filteredEntries}
          getName={(row) => pickText(row.label, "es")}
          loading={loading}
          search={search}
          onClearSearch={() => setSearch("")}
          error={loadError}
          errorTitle={t("couldNotLoadDictionary")}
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
                    <FormField
                      control={form.control}
                      name={column}
                      render={({ field, fieldState }) => {
                        const name = t(column === "label" ? "labelField" : "descriptionLabel");
                        const errorId = `intolerance-${column}-error`;
                        return (
                          <FormItem>
                            <MultilingualInput
                              label={name}
                              hideLabel
                              required={column === "label"}
                              initialLanguage="es"
                              placeholder={column === "label" ? `${name} *` : name}
                              autoFocus={column === "label"}
                              value={field.value}
                              onChange={field.onChange}
                              errorId={fieldState.invalid ? errorId : undefined}
                            />
                            {fieldState.invalid && (
                              <FieldError id={errorId}>{t("allLanguagesRequired")}</FieldError>
                            )}
                            {column === "label" && saveError && (
                              <FieldError>{saveError}</FieldError>
                            )}
                          </FormItem>
                        );
                      }}
                    />
                  </TableDraftCell>
                ))}
              </TableDraftRow>
            ) : (
              <TableAddRow
                label={t("addIntolerance")}
                colSpan={3}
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
                  icon: <PencilSimpleIcon aria-hidden="true" />,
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
        pending={form.formState.isSubmitting}
        dirty={form.formState.isDirty}
        onOpenChange={(o) => !o && setEditing(undefined)}
        icon={ForkKnifeIcon}
        title={editing ? t("editIntoleranceTitle") : t("addIntolerance")}
        description={t("provideLabelEveryLocaleDesc")}
        footer={
          <SubmitButton form={FORM_ID} pending={form.formState.isSubmitting}>
            {editing ? t("saveChanges") : t("addIntolerance")}
          </SubmitButton>
        }
      >
        <Form {...form}>
          <form
            noValidate
            id={FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-(--space-within-section)"
          >
            {(["label", "description"] as const).map((name) => (
              <FormField
                key={name}
                control={form.control}
                name={name}
                render={({ field, fieldState }) => (
                  <FormItem>
                    <MultilingualInput
                      label={t(name === "label" ? "labelField" : "descriptionLabel")}
                      required={name === "label"}
                      value={field.value}
                      onChange={field.onChange}
                      errorId={fieldState.invalid ? `intolerance-${name}-error` : undefined}
                    />
                    {fieldState.invalid && (
                      <FieldError id={`intolerance-${name}-error`}>
                        {t("allLanguagesRequired")}
                      </FieldError>
                    )}
                  </FormItem>
                )}
              />
            ))}
            {saveError && <FieldError>{saveError}</FieldError>}
            <TranslateButton
              texts={reviewTextsOf(form.watch(), t)}
              onApply={(approved) => {
                const next = applyReviewedTexts(form.getValues(), approved);
                form.setValue("label", next.label, { shouldDirty: true });
                form.setValue("description", next.description, { shouldDirty: true });
                form.clearErrors();
              }}
            />
          </form>
        </Form>
      </SidePanelEditor>
      {removal.dialog}
    </div>
  );
}
