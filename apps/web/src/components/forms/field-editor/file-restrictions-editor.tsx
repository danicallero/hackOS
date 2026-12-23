"use client";

import { fieldUploadMaxMb, UPLOAD_MAX_MB } from "@hackos/shared/forms";
import { SwitchRow } from "@/components/common/form-rows";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TemplateField } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

/** H12 */
export function FileRestrictionsEditor({
  projectMode = false,
  field,
  onChange,
}: {
  field: TemplateField;
  onChange: (patch: Partial<TemplateField>) => void;
  projectMode?: boolean;
}) {
  const { t } = useLocale();
  const restrictTypes = field.allowed_file_types !== undefined;
  return (
    <div className="space-y-4">
      <SwitchRow
        plain
        id="restrict-file-types"
        label={t("restrictFileTypesLabel")}
        labelClassName="font-medium"
        checked={restrictTypes}
        onCheckedChange={(checked) => onChange({ allowed_file_types: checked ? [] : undefined })}
      />
      {restrictTypes && (
        <div className="space-y-(--space-related)">
          <Label htmlFor="allowed-file-types" className="text-muted-foreground type-label">
            {t("allowedFileTypesLabel")}
          </Label>
          <Input
            id="allowed-file-types"
            value={(field.allowed_file_types ?? []).join(", ")}
            onChange={(e) =>
              onChange({
                allowed_file_types: e.target.value
                  .split(",")
                  .map((s) => s.trim().toLowerCase())
                  .filter(Boolean),
              })
            }
            placeholder=".pdf, .png, .jpg"
          />
          <p className="type-meta">{t("allowedFileTypesDesc")}</p>
        </div>
      )}
      <div className="space-y-(--space-related)">
        <Label htmlFor="max-file-size-mb" className="text-muted-foreground type-label">
          {t("maxSizeMbLabel")}
        </Label>
        <Input
          id="max-file-size-mb"
          type="number"
          min={1}
          max={UPLOAD_MAX_MB}
          value={field.max_file_size_mb === undefined ? "" : fieldUploadMaxMb(field)}
          onChange={(e) =>
            onChange({
              max_file_size_mb: e.target.value
                ? fieldUploadMaxMb({ max_file_size_mb: Number(e.target.value) })
                : undefined,
            })
          }
          placeholder={String(UPLOAD_MAX_MB)}
        />
        <p className="type-meta">{t("blankMaxUploadDesc", { maxMb: UPLOAD_MAX_MB })}</p>
      </div>
      {!projectMode && (
        <>
          <SwitchRow
            plain
            id="shareable-with-sponsors"
            label={t("shareableWithSponsorsLabel")}
            labelClassName="font-medium"
            hint={t("shareableWithSponsorsDesc")}
            checked={field.shareable_with_sponsors ?? false}
            onCheckedChange={(v) => onChange({ shareable_with_sponsors: v })}
          />
          <SwitchRow
            plain
            id="profile-cv"
            label={t("profileCvFieldLabel")}
            labelClassName="font-medium"
            hint={t("profileCvFieldDesc")}
            checked={field.profile_cv ?? false}
            onCheckedChange={(v) => onChange({ profile_cv: v })}
          />
        </>
      )}
    </div>
  );
}
