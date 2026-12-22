"use client";

import { sponsorShareKey } from "@hackos/shared/applications";
import { SectionProgress } from "@/components/common/form-columns";
import { TemplateFieldControl } from "@/components/common/template-field-control";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import type { FieldValue } from "@/lib/my-applications";
import { requiredProgress } from "@/lib/required-answers";
import { ApplicationSectionList } from "./application-section-list";

interface Props {
  applicationId: number;
  template: TemplateField[];
  sections: FormSection[];
  values: Record<string, unknown>;
  fieldErrors: Record<string, string | undefined>;
  disabled: boolean;
  onChange: (key: string, value: FieldValue) => void;
  onBlur: (field: TemplateField, value: unknown) => void;
}

/** H11, H12 */
export function ApplicationFields({
  applicationId,
  template,
  sections,
  values,
  fieldErrors,
  disabled,
  onChange,
  onBlur,
}: Props) {
  const { t, language } = useLocale();
  return (
    <ApplicationSectionList
      template={template}
      sections={sections}
      untitled={t("yourAnswers")}
      progress={(fields) => (
        <SectionProgress
          {...requiredProgress(fields, values)}
          invalid={fields.some((field) => fieldErrors[field.key])}
        />
      )}
    >
      {(fields, section) => {
        const description = section?.description && pickText(section.description, language);
        return (
          <div className="space-y-4 pt-2 pb-4">
            {description && (
              <p className="text-muted-foreground text-pretty text-sm">{description}</p>
            )}
            {fields.map((field) => (
              <TemplateFieldControl
                key={field.key}
                field={field}
                applicationId={applicationId}
                value={values[field.key] as FieldValue}
                onChange={(value) => onChange(field.key, value)}
                onBlur={(value) => onBlur(field, value)}
                disabled={disabled}
                lang={language}
                error={fieldErrors[field.key]}
                sharedWithSponsors={values[sponsorShareKey(field.key)] === true}
                onSharedWithSponsorsChange={(value) => onChange(sponsorShareKey(field.key), value)}
              />
            ))}
          </div>
        );
      }}
    </ApplicationSectionList>
  );
}
