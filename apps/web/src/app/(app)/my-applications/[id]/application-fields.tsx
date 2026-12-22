"use client";

import { sponsorShareKey } from "@hackos/shared/applications";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { TemplateFieldControl } from "@/components/common/template-field-control";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import type { FieldValue } from "@/lib/my-applications";
import { ApplicationSectionList } from "./application-section-list";
import { hasAnswer } from "./application-sections";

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

export function requiredProgress(fields: TemplateField[], values: Record<string, unknown>) {
  const required = fields.filter((field) => field.required);
  const done = required.filter((field) =>
    field.kind === "checkbox" ? values[field.key] === true : hasAnswer(values[field.key]),
  ).length;
  return { done, total: required.length };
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

function SectionProgress({
  done,
  total,
  invalid,
}: {
  done: number;
  total: number;
  invalid: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      {total > 0 && (
        <span className="sr-only">{t("requiredAnswersProgress", { done, total })}</span>
      )}
      {invalid ? (
        <>
          <span className="sr-only">{t("hasFieldErrors")}</span>
          <WarningCircleIcon aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        </>
      ) : total > 0 && done === total ? (
        <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-primary" weight="bold" />
      ) : (
        total > 0 && (
          <span
            aria-hidden="true"
            className="shrink-0 text-meta text-muted-foreground tabular-nums"
          >
            {done}/{total}
          </span>
        )
      )}
    </>
  );
}
