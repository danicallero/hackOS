"use client";

import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EmptyLine } from "@/components/common/empty-state";
import { MultiSelect } from "@/components/common/multi-select";

// H11

import { LOCALES } from "@hackos/shared/application-form";
import { useState } from "react";
import { LinkifiedText } from "@/components/common/linkified-text";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { groupApplicationFields } from "@/lib/application-field-groups";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

/** H11 */
export function FormPreviewSheet({
  open,
  onOpenChange,
  name,
  fields,
  sections,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  name: string;
  fields: TemplateField[];
  sections: FormSection[];
}) {
  const { t, language } = useLocale();
  const [locale, setLocale] = useState<Language>(language);
  return (
    <SidePanelEditor
      icon={EyeIcon}
      open={open}
      onOpenChange={onOpenChange}
      title={t("previewTitle", { name })}
      size="wide"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="form-preview-locale">{t("previewLocale")}</Label>
          <Select value={locale} onValueChange={(value) => setLocale(value as Language)}>
            <SelectTrigger id="form-preview-locale" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LOCALES.map((item) => (
                <SelectItem key={item} value={item}>
                  {item.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <FormPreviewPanel fields={fields} sections={sections} locale={locale} />
      </div>
    </SidePanelEditor>
  );
}

function FormPreviewPanel({
  fields,
  sections,
  locale,
}: {
  fields: TemplateField[];
  sections: FormSection[];
  locale: Language;
}) {
  const { t } = useLocale();
  const groups = groupApplicationFields(fields, sections);
  return (
    <div className="space-y-(--space-within-section)">
      {groups.map((group, i) => (
        <div key={group.section?.key ?? `ungrouped-${i}`} className="space-y-3">
          {group.section && (
            <div className="space-y-0.5">
              <p className="type-section-title text-balance">
                {pickText(group.section.title, locale) || t("sections")}
              </p>
              {group.section.description && pickText(group.section.description, locale) && (
                <p className="text-muted-foreground text-pretty text-sm">
                  {pickText(group.section.description, locale)}
                </p>
              )}
            </div>
          )}
          <FieldGroupFields fields={group.fields} locale={locale} />
        </div>
      ))}
    </div>
  );
}

function FieldGroupFields({ fields, locale }: { fields: TemplateField[]; locale: Language }) {
  return (
    <div className="space-y-4">
      {fields.map((f) => (
        <FieldPreviewRow key={f.key} field={f} locale={locale} />
      ))}
    </div>
  );
}

/** No label: the active `FieldEditor` supplies its own. */
function AnswerPreviewControl({ field: f, locale }: { field: TemplateField; locale: Language }) {
  const { t } = useLocale();
  const opts = f.options ?? [];
  const fieldId = `preview-${f.key}`;
  const customPlaceholder = f.placeholder ? pickText(f.placeholder, locale) : "";
  if (f.kind === "library")
    return (
      <MultiSelect
        id={fieldId}
        aria-required={f.required}
        options={[]}
        value={[]}
        onChange={() => {}}
        disabled
      />
    );
  if (f.kind === "textarea") {
    return (
      <Textarea
        id={fieldId}
        aria-required={f.required}
        disabled
        rows={2}
        placeholder={customPlaceholder || undefined}
      />
    );
  }
  if (f.kind === "checkbox") {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <input id={fieldId} type="checkbox" disabled /> {t("yesNoText")}
      </div>
    );
  }
  if (f.kind === "select" || f.kind === "multiselect") {
    return (
      <div className="flex flex-wrap gap-(--space-related)">
        {opts.length === 0 ? (
          <EmptyLine className="w-full py-3">{t("noOptionsDefined")}</EmptyLine>
        ) : (
          opts.map((o, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: options are positional and their value can be transiently blank/duplicate while being edited
            <span key={i} className="border-input rounded-control border px-2 py-0.5 text-sm">
              {pickText(o.label, locale) || o.value}
            </span>
          ))
        )}
        {f.kind === "multiselect" && opts.length > 0 && (
          <span className="type-meta">{t("chooseAnyHint")}</span>
        )}
      </div>
    );
  }
  return (
    <Input
      id={fieldId}
      aria-required={f.required}
      disabled
      type={
        f.kind === "number" || f.kind === "birth_year"
          ? "number"
          : f.kind === "date"
            ? "date"
            : f.kind === "phone"
              ? "tel"
              : "text"
      }
      placeholder={
        customPlaceholder ||
        (f.kind === "file"
          ? t("fieldKindFile")
          : f.kind === "birth_year"
            ? t("birthYearPlaceholder")
            : f.kind === "university"
              ? t("universityPickerPlaceholder")
              : undefined)
      }
    />
  );
}

function FieldPreviewRow({ field: f, locale }: { field: TemplateField; locale: Language }) {
  const { t } = useLocale();
  const label = pickText(f.label, locale) || t("primaryApplicantLabel");
  const fieldId = `preview-${f.key}`;
  const isChoice = f.kind === "select" || f.kind === "multiselect";
  return (
    <div className="space-y-(--space-related)">
      {isChoice ? (
        <p className="type-label">{label}</p>
      ) : (
        <Label htmlFor={fieldId} required={f.required}>
          {f.kind === "checkbox" ? <LinkifiedText text={label} /> : label}
        </Label>
      )}
      <AnswerPreviewControl field={f} locale={locale} />
      {f.help_text && pickText(f.help_text, locale) && (
        <p className="type-meta">
          <LinkifiedText text={pickText(f.help_text, locale)} />
        </p>
      )}
    </div>
  );
}
