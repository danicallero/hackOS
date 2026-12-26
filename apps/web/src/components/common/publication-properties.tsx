"use client";

import { DateProperty, SelectProperty } from "@/components/common/property-list";
import type { Visibility } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";

/** H45, H48: showing a record clears its scheduled date; a hidden one with a date is scheduled. */
export function PublicationProperties({
  visibility,
  availableFrom,
  hint,
  onSave,
}: {
  visibility: Visibility;
  availableFrom: string | null;
  hint?: string;
  onSave: (next: { visibility: Visibility; availableFrom: string | null }) => Promise<unknown>;
}) {
  const { t } = useLocale();
  return (
    <>
      <SelectProperty
        label={t("colVisibility")}
        hint={hint}
        value={visibility}
        options={[
          { value: "visible", label: t("visibleLabel") },
          { value: "hidden", label: t("hiddenOption") },
        ]}
        // Undo calls this same closure, which still holds the date that showing the record cleared.
        onSave={(next) =>
          next === "visible"
            ? onSave({ visibility: "visible", availableFrom: null })
            : onSave({ visibility: "hidden", availableFrom })
        }
      />
      {visibility === "hidden" && (
        <DateProperty
          label={t("publishAtLabel")}
          value={availableFrom}
          onSave={(next) => onSave({ visibility: "hidden", availableFrom: next })}
        />
      )}
    </>
  );
}
