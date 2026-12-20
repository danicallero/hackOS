"use client";

// T-shirt size catalog (H12), rendered inside the Libraries page's tab.
// Same shared-reference-list shape as food intolerances and universities —
// the options every shirt-size picker in the app renders (applications,
// invite claim, profile self-edit, staff user-edit) — stored as a single
// event_config column, edited via GET/PUT /api/event (capability
// INTOLERANCES_MANAGE, same as the rest of this page).
//
// Sizes are stored as plain text on each person, so the list order is only
// presentation: rows are drag-reorderable, but a saved size is not editable
// in place (renaming would orphan everyone holding it). To rename, add the new
// size and remove the old one — the API refuses to drop a size still in use.

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { zodResolver } from "@hookform/resolvers/zod";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { IconButton } from "@/components/common/icon-button";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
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
  const shirtSizeFields = useFieldArray({ control, name: "shirtSizes" });
  const sensors = useSortableSensors();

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
      toast.error(
        inUse
          ? t("shirtSizesInUseError", {
              sizes: inUse.map((s) => `${s.value} (${s.count})`).join(", "),
            })
          : apiErrorText(err, t, t("couldNotSaveEventSettings")),
        t("toastShirtSizes"),
      );
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-[var(--control-height-default)] w-full" />
        <Skeleton className="h-[var(--control-height-default)] w-2/3" />
      </div>
    );
  }
  if (error || !config) {
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadEventSettings"))}
        onRetry={reload}
      />
    );
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-132 space-y-2">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={shirtSizeFields.fields.map((f) => f.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="divide-y divide-border/60 border-y border-border/60">
              {shirtSizeFields.fields.map((item, index) => (
                <SortableItem key={item.id} id={item.id}>
                  {({ attributes, listeners }) => (
                    <FormField
                      control={form.control}
                      name={`shirtSizes.${index}.value`}
                      render={({ field }) => (
                        <FormItem className="group/size gap-0">
                          <div className="flex min-h-10 items-center gap-2">
                            {/* The handle shows on hover; touch keeps it visible. */}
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
                              <XIcon aria-hidden="true" />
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
        </DndContext>
        <LibraryAddButton
          label={t("addSize")}
          onClick={() => shirtSizeFields.append({ value: "", saved: false })}
        />
        {form.formState.errors.shirtSizes?.root?.message && (
          <p className="text-destructive text-sm">{t("shirtSizesDuplicateError")}</p>
        )}
        <ContextualSaveBar
          dirty={formState.isDirty}
          pending={formState.isSubmitting}
          onDiscard={() =>
            reset({ shirtSizes: config.shirtSizes.map((value) => ({ value, saved: true })) })
          }
        />
      </form>
    </Form>
  );
}
