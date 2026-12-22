"use client";

import type { ReactNode } from "react";
import { PageSection } from "@/components/common/page-section";
import { PlainButton } from "@/components/common/plain-button";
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
  const { t, language } = useLocale();
  const groups = groupApplicationFields(template, sections).map((group, index) => ({
    ...group,
    anchor: `application-section-${index}`,
    title: group.section ? pickText(group.section.title, language) : index === 0 ? untitled : null,
  }));
  const titled = groups.flatMap(({ title, ...group }) => (title ? [{ ...group, title }] : []));

  return (
    <div className="grid min-w-0 items-start lg:grid-cols-[minmax(0,var(--page-width-form))_18rem]">
      <div className="min-w-0 space-y-(--page-section-gap)">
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
      </div>
      {titled.length > 1 && (
        <aside className="min-w-0 max-lg:hidden lg:sticky lg:top-6 lg:ps-12">
          <PageSection prominent title={t("sections")}>
            <ul>
              {titled.map(({ anchor, title, fields }) => (
                <li key={anchor}>
                  <PlainButton
                    onClick={() => {
                      const target = document.getElementById(anchor);
                      target?.scrollIntoView({ block: "start" });
                      target?.focus({ preventScroll: true });
                    }}
                    className="row-link flex min-h-control w-[calc(100%+1.25rem)] items-center gap-(--space-related) py-1.5 text-left text-sm"
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
                    {progress?.(fields)}
                  </PlainButton>
                </li>
              ))}
            </ul>
          </PageSection>
        </aside>
      )}
    </div>
  );
}
