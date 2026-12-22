"use client";

import type { ReactNode } from "react";
import { FormColumns } from "@/components/common/form-columns";
import { PageSection } from "@/components/common/page-section";
import { groupApplicationFields } from "@/lib/application-field-groups";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";

/** H11, H12: filling the form in and reading it afterwards share one column and one index. */
export function ApplicationSectionList({
  template,
  sections,
  untitled,
  children,
  progress,
}: {
  template: TemplateField[];
  sections: FormSection[];
  /** Heading of the questions that come before any section. */
  untitled: string;
  children: (fields: TemplateField[], section: FormSection | null) => ReactNode;
  /** What the index says about a section. */
  progress?: (fields: TemplateField[]) => ReactNode;
}) {
  const { language } = useLocale();
  const groups = groupApplicationFields(template, sections).map((group, index) => ({
    ...group,
    anchor: `application-section-${index}`,
    title: group.section ? pickText(group.section.title, language) : index === 0 ? untitled : null,
  }));
  const titled = groups.flatMap(({ title, ...group }) => (title ? [{ ...group, title }] : []));

  return (
    <FormColumns
      index={titled.map(({ anchor, title, fields }) => ({
        anchor,
        title,
        indicator: progress?.(fields),
      }))}
    >
      {groups.map(({ section, fields, anchor, title }) =>
        title ? (
          <PageSection key={anchor} prominent title={title} anchor={anchor}>
            {children(fields, section)}
          </PageSection>
        ) : (
          <div key={anchor} className="border-t pt-2">
            {children(fields, section)}
          </div>
        ),
      )}
    </FormColumns>
  );
}
