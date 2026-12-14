"use client";

// H34, H38: judging notification timings; access is gated by QUEUE_ADMIN in Event settings.

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { type Control, useForm } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueSettings, updateQueueSettings } from "@/lib/queue";
import type { SaveState } from "@/lib/save-state";
import { toast } from "@/lib/toast";

// Pre-call and called-too-long minutes (H38, H34): the automatic "you're up
// soon" notification and the staff warning.
const PRE_CALL_RANGE = { min: 0, max: 240 };
const CALLED_TOO_LONG_RANGE = { min: 1, max: 240 };

const inRange = (value: string, { min, max }: { min: number; max: number }) =>
  /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;

const schema = z.object({
  preCallMinutes: z.string().refine((v) => inRange(v, PRE_CALL_RANGE), "range"),
  calledTooLongMinutes: z.string().refine((v) => inRange(v, CALLED_TOO_LONG_RANGE), "range"),
});

type Values = z.infer<typeof schema>;

function fromSettings(settings: QueueSettings): Values {
  return {
    preCallMinutes: String(settings.pre_call_notification_eta_minutes),
    calledTooLongMinutes: String(settings.called_too_long_threshold_minutes),
  };
}

function MinutesField({
  control,
  name,
  label,
  range,
}: {
  control: Control<Values>;
  name: "preCallMinutes" | "calledTooLongMinutes";
  label: string;
  range: { min: number; max: number };
}) {
  const { t } = useLocale();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              {...field}
              type="number"
              inputMode="numeric"
              min={range.min}
              max={range.max}
              className="w-24"
            />
          </FormControl>
          {fieldState.error && (
            <p role="alert" className="text-destructive text-sm">
              {t("timingRangeError", range)}
            </p>
          )}
        </FormItem>
      )}
    />
  );
}

export function JudgingWindowTab({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      preCallMinutes: "10",
      calledTooLongMinutes: "10",
    },
  });
  const { reset, formState } = form;

  useEffect(() => {
    getQueueSettings()
      .then((settings) => {
        reset(fromSettings(settings));
        setLoaded(true);
      })
      .catch((err) =>
        toast.error(apiErrorText(err, t, t("couldNotLoadJudgingAlerts")), t("judgingAlertsTitle")),
      );
  }, [reset, t]);

  useEffect(() => {
    onDirtyChange?.(formState.isDirty);
    return () => onDirtyChange?.(false);
  }, [formState.isDirty, onDirtyChange]);

  async function onSubmit(values: Values) {
    setSaveState("saving");
    try {
      const next = await updateQueueSettings({
        preCallNotificationEtaMinutes: Number(values.preCallMinutes),
        calledTooLongThresholdMinutes: Number(values.calledTooLongMinutes),
      });
      reset(fromSettings(next));
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveJudgingAlerts")), t("judgingAlertsTitle"));
    }
  }

  if (!loaded) return null;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-6">
        <SectionCard
          variant="plain"
          footer={
            <FormActions
              pending={formState.isSubmitting}
              state={saveState === "error" ? "error" : formState.isDirty ? "unsaved" : saveState}
            />
          }
        >
          <MinutesField
            control={form.control}
            name="preCallMinutes"
            label={t("judgingPreCallMinutes")}
            range={PRE_CALL_RANGE}
          />
          <MinutesField
            control={form.control}
            name="calledTooLongMinutes"
            label={t("judgingCalledTooLongMinutes")}
            range={CALLED_TOO_LONG_RANGE}
          />
        </SectionCard>
      </form>
    </Form>
  );
}
