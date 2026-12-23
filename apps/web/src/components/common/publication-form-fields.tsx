"use client";

import type { FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Visibility } from "@/lib/challenges";
import { toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/**
 * H45, H48: showing a record clears its scheduled date. Scheduling is one of the choices, so it is
 * found where the state is chosen.
 */
export function PublicationFormFields<
  T extends FieldValues & { visibility: Visibility; availableFrom: string },
>({
  id,
  form,
  scheduled,
  setScheduled,
}: {
  id: string;
  form: UseFormReturn<T>;
  scheduled: boolean;
  setScheduled: (scheduled: boolean) => void;
}) {
  const { t } = useLocale();
  const set = (name: "visibility" | "availableFrom", value: string) =>
    form.setValue(name as Path<T>, value as PathValue<T, Path<T>>, { shouldDirty: true });
  const visibility = form.watch("visibility" as Path<T>) as Visibility;
  const isScheduled = visibility === "hidden" && scheduled;

  function choose(option: Visibility | "scheduled") {
    const schedule = option === "scheduled";
    set("visibility", schedule ? "hidden" : option);
    if (schedule || scheduled || option === "visible") {
      setScheduled(schedule);
      set("availableFrom", schedule ? toDatetimeLocal(new Date().toISOString()) : "");
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor={`${id}-visibility`} required>
          {t("colVisibility")}
        </Label>
        <Select
          value={isScheduled ? "scheduled" : visibility}
          onValueChange={(value) => choose(value as Visibility | "scheduled")}
        >
          <SelectTrigger id={`${id}-visibility`} aria-required className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="visible">{t("visibleLabel")}</SelectItem>
            <SelectItem value="hidden">{t("hiddenOption")}</SelectItem>
            <SelectItem value="scheduled">{t("dataStatusScheduled")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isScheduled && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-publish-at`}>{t("publishAtLabel")}</Label>
          <DateTimeInput
            id={`${id}-publish-at`}
            value={form.watch("availableFrom" as Path<T>) as string}
            onChange={(value) => set("availableFrom", value)}
          />
        </div>
      )}
    </div>
  );
}
