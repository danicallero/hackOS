"use client";

// Presence policy category (H24): the certainty window behind automatic presence
// estimation. Keep the policy's consequence beside its control (H24).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { SectionCard } from "@/components/common/section-card";
import { AttendanceEvidenceExports } from "@/components/exports/attendance-evidence-exports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";

const createSchema = (t: Translate) =>
  z.object({
    presenceCertaintyWindowMinutes: z
      .number({ error: t("fieldMustBeNumber") })
      .int(t("fieldMustBeNumber"))
      .min(15, t("tooSmall"))
      .max(10080, t("tooLarge")),
  });

type Values = z.infer<ReturnType<typeof createSchema>>;

function fromConfig(cfg: EventConfig): Values {
  return {
    presenceCertaintyWindowMinutes: cfg.presenceCertaintyWindowMinutes,
  };
}

export function PresenceTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const canReview = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema(t)),
    defaultValues: { presenceCertaintyWindowMinutes: 720 },
  });
  const { reset, formState } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (config) reset(fromConfig(config), { keepDirtyValues: true });
  }, [config, reset]);

  async function onSubmit(values: Values) {
    setSaveState("saving");
    try {
      const next = await api.put<EventConfig>("/api/event", {
        presenceCertaintyWindowMinutes: values.presenceCertaintyWindowMinutes,
      });
      applyConfig(next);
      reset(fromConfig(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("attendanceTab") });
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveEventSettings")), t("attendanceTab"));
    }
  }

  if (!config || status === "error") {
    return <EventConfigLoadState />;
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="space-y-6 pt-0"
        footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
      >
        <RowGroup>
          <FieldRow
            id="presence-certainty-window"
            label={t("certaintyWindow")}
            hint={t("certaintyWindowDesc")}
            error={formState.errors.presenceCertaintyWindowMinutes?.message}
          >
            <Input
              id="presence-certainty-window"
              type="number"
              min={15}
              max={10080}
              step={15}
              className="w-24"
              aria-describedby="presence-certainty-window-hint"
              {...form.register("presenceCertaintyWindowMinutes", { valueAsNumber: true })}
            />
          </FieldRow>
        </RowGroup>
        <div className="flex flex-wrap items-center gap-2">
          <AttendanceEvidenceExports />
          {canReview && (
            <Button asChild variant="outline">
              <Link href="/logistics/presence?tab=certificates">
                {t("certificateReviewAttendance")}
              </Link>
            </Button>
          )}
        </div>
      </SectionCard>
    </form>
  );
}
