"use client";

// R011

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { type DefaultValues, type FieldValues, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { useEventConfig } from "./event-config-context";

export function useConfigForm<V extends FieldValues>({
  schema,
  defaultValues,
  fromConfig,
  toastKey,
  onDirtyChange,
  onSaved,
}: {
  schema: z.ZodType<V, V>;
  defaultValues: DefaultValues<V>;
  fromConfig: (config: EventConfig) => V;
  toastKey: MessageKey;
  onDirtyChange: (dirty: boolean) => void;
  onSaved?: (saved: EventConfig) => void;
}) {
  const { t } = useLocale();
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<V>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues,
  });
  const { reset, formState } = form;
  const { saveError, failSave, clearSaveError } = useSaveError(useWatch({ control: form.control }));
  const [loaded, setLoaded] = useState(false);
  // Reading dirtyFields subscribes, so react-hook-form preserves dirty values during reset.
  void formState.dirtyFields;
  const [, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (!config) return;
    reset(fromConfig(config), { keepDirtyValues: true });
    // Fields mount with the stored values: MultilingualInput picks its language only once.
    setLoaded(true);
  }, [config, reset, fromConfig]);

  async function save(payload: Record<string, unknown>) {
    setSaveState("saving");
    clearSaveError();
    try {
      const next = await api.put<EventConfig>("/api/event", payload);
      applyConfig(next);
      reset(fromConfig(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t(toastKey) });
      onSaved?.(next);
    } catch (err) {
      setSaveState("error");
      failSave(apiErrorText(err, t, t("couldNotSaveEventSettings")));
    }
  }

  return {
    form,
    save,
    saveError,
    discard: () => {
      clearSaveError();
      if (config) reset(fromConfig(config));
    },
    ready: loaded && config !== null && status !== "error",
  };
}
