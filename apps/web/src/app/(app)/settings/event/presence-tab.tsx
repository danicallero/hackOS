"use client";

// Presence policy category (H24): the certainty window behind automatic presence
// estimation. Keep the policy's consequence beside its control (H24).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { z } from "zod";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { AttendanceEvidenceExports } from "@/components/exports/attendance-evidence-exports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Translate, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import type { EventConfig } from "@/lib/types";
import { ConfigForm } from "./config-form";
import { EventConfigLoadState } from "./event-config-context";
import { useConfigForm } from "./use-config-form";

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
  const { form, saveState, save, ready } = useConfigForm<Values>({
    schema: createSchema(t),
    defaultValues: { presenceCertaintyWindowMinutes: 720 },
    fromConfig,
    toastKey: "attendanceTab",
    onDirtyChange,
  });
  const { formState } = form;

  async function onSubmit(values: Values) {
    await save({
      presenceCertaintyWindowMinutes: values.presenceCertaintyWindowMinutes,
    });
  }

  if (!ready) {
    return <EventConfigLoadState />;
  }

  return (
    <ConfigForm
      onSubmit={form.handleSubmit(onSubmit)}
      pending={formState.isSubmitting}
      state={saveState}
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
    </ConfigForm>
  );
}
