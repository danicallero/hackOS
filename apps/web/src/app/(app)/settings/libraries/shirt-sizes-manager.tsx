"use client";

// H12: people store the size as text, so renaming one would orphan its holders; the API refuses to
// drop a size in use.

import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { zodResolver } from "@hookform/resolvers/zod";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useEffect } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { LoadFailure } from "@/components/common/load-failure";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SortableArea } from "@/components/common/sortable-area";
import { FieldError } from "@/components/ui/field-error";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useSaveError } from "@/hooks/use-save-error";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { EventConfig } from "@/lib/types";
import { useEventSettingsResource } from "../event/event-config-context";
import { LibraryAddButton } from "./library-add-button";

const schema = z.object({
  shirtSizes: z
    .array(z.object({ value: z.string().trim().min(1).max(10), saved: z.boolean() }))
    .min(1)
    .refine(
      (sizes) => new Set(sizes.map((s) => s.value.toLowerCase())).size === sizes.length,
      "duplicate",
    ),
});

type Values = z.infer<typeof schema>;

export function ShirtSizesManager() {
  const { t } = useLocale();
  const { data: config, loading, error, reload, mutate } = useEventSettingsResource();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: { shirtSizes: [] },
  });
  const { reset, formState, control } = form;
  const { saveError, failSave, clearSaveError } = useSaveError(useWatch({ control }));
  const shirtSizeFields = useFieldArray({ control, name: "shirtSizes" });

  useEffect(() => {
    if (config) {
      reset(
        { shirtSizes: config.shirtSizes.map((value) => ({ value, saved: true })) },
        { keepDirtyValues: true },
      );
    }
  }, [config, reset]);

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = shirtSizeFields.fields.findIndex((f) => f.id === active.id);
    const to = shirtSizeFields.fields.findIndex((f) => f.id === over.id);
    if (from !== -1 && to !== -1) shirtSizeFields.move(from, to);
  }

  async function onSubmit(values: Values) {
    clearSaveError();
    try {
      const next = await api.put<EventConfig>("/api/event", {
        shirtSizes: values.shirtSizes.map((s) => s.value.trim()),
      });
      mutate(next);
      reset({ shirtSizes: next.shirtSizes.map((value) => ({ value, saved: true })) });
    } catch (err) {
      const inUse =
        err instanceof ApiError
          ? (err.details as { shirtSizesInUse?: { value: string; count: number }[] } | undefined)
              ?.shirtSizesInUse
          : undefined;
      failSave(
        inUse
          ? t("shirtSizesInUseError", {
              sizes: inUse.map((s) => `${s.value} (${s.count})`).join(", "),
            })
          : apiErrorText(err, t, t("couldNotSaveEventSettings")),
      );
    }
  }

  if (loading) {
    return (
      <SkeletonRegion>
        <SkeletonRows rows={3} compact />
      </SkeletonRegion>
    );
  }
  if (error || !config) {
    return <LoadFailure title={t("couldNotLoadEventSettings")} error={error} onRetry={reload} />;
  }

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-132 space-y-2">
        <SortableArea onDragEnd={handleDragEnd}>
          <SortableContext
            items={shirtSizeFields.fields.map((f) => f.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="divide-y divide-border border-y border-border">
              {shirtSizeFields.fields.map((item, index) => (
                <SortableItem key={item.id} id={item.id}>
                  {({ attributes, listeners }) => (
                    <FormField
                      control={form.control}
                      name={`shirtSizes.${index}.value`}
                      render={({ field }) => (
                        <FormItem className="group/size gap-0">
                          <div className="flex min-h-10 items-center gap-2">
                            {/* Touch keeps the handle visible. */}
                            <span className="opacity-0 transition-opacity group-focus-within/size:opacity-100 group-hover/size:opacity-100 pointer-coarse:opacity-100">
                              <DragHandle
                                attributes={attributes}
                                listeners={listeners}
                                label={t("dragToReorderAria", { name: field.value })}
                              />
                            </span>
                            {item.saved ? (
                              <span className="min-w-0 flex-1 text-sm">{field.value}</span>
                            ) : (
                              <FormControl>
                                <Input
                                  {...field}
                                  autoFocus
                                  maxLength={10}
                                  aria-label={t("addSize")}
                                  className="w-24"
                                />
                              </FormControl>
                            )}
                            <IconButton
                              type="button"
                              variant="ghost"
                              label={t("removeItemLabel", { name: field.value })}
                              className="ml-auto text-muted-foreground"
                              disabled={shirtSizeFields.fields.length <= 1}
                              onClick={() => shirtSizeFields.remove(index)}
                            >
                              <TrashIcon aria-hidden="true" />
                            </IconButton>
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </SortableItem>
              ))}
            </div>
          </SortableContext>
        </SortableArea>
        <LibraryAddButton
          label={t("addSize")}
          onClick={() => shirtSizeFields.append({ value: "", saved: false })}
        />
        {form.formState.errors.shirtSizes?.root?.message && (
          <FieldError>{t("shirtSizesDuplicateError")}</FieldError>
        )}
        <ContextualSaveBar
          dirty={formState.isDirty}
          pending={formState.isSubmitting}
          error={saveError}
          onDiscard={() =>
            reset({ shirtSizes: config.shirtSizes.map((value) => ({ value, saved: true })) })
          }
        />
      </form>
    </Form>
  );
}
