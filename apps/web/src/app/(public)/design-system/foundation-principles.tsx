"use client";

import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Surface } from "@/components/ui/surface";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { DocSection, DoDont } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

interface Principle {
  id: string;
  title: MessageKey;
  rules: readonly MessageKey[];
}

export const PRINCIPLES: readonly Principle[] = [
  {
    id: "layout",
    title: "dsPrincipleLayoutTitle",
    rules: ["dsPrincipleLayout1", "dsPrincipleLayout2", "dsPrincipleLayout3"],
  },
  {
    id: "copy",
    title: "dsPrincipleCopyTitle",
    rules: ["dsPrincipleCopy1", "dsPrincipleCopy2", "dsPrincipleCopy3"],
  },
  {
    id: "actions",
    title: "dsPrincipleActionsTitle",
    rules: ["dsPrincipleActions1", "dsPrincipleActions2", "dsPrincipleActions3"],
  },
  {
    id: "feedback",
    title: "dsPrincipleFeedbackTitle",
    rules: ["dsPrincipleFeedback1", "dsPrincipleFeedback2", "dsPrincipleFeedback3"],
  },
  {
    id: "lists",
    title: "dsPrincipleListsTitle",
    rules: ["dsPrincipleLists1", "dsPrincipleLists2"],
  },
  {
    id: "access",
    title: "dsPrincipleAccessTitle",
    rules: ["dsPrincipleAccess1", "dsPrincipleAccess2", "dsPrincipleAccess3"],
  },
];

export const PRINCIPLE_ANCHORS = PRINCIPLES.map(({ id, title }) => ({ id, title }));

function Rules({ rules }: { rules: readonly MessageKey[] }) {
  const { t } = useLocale();
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {rules.map((rule) => (
        <li key={rule}>{t(rule)}</li>
      ))}
    </ul>
  );
}

function LayoutExamples() {
  const { t } = useLocale();
  const rows = SAMPLE_PEOPLE.slice(0, 2);
  return (
    <DoDont
      items={[
        {
          do: {
            text: "dsPrincipleLayoutDo",
            demo: (
              <div className="w-full">
                <PageSection title={t("designSystemSamplePeople")}>
                  <RowList>
                    {rows.map((person) => (
                      <PageRow key={person.id} href={null} compact title={person.name} />
                    ))}
                  </RowList>
                </PageSection>
              </div>
            ),
          },
          dont: {
            text: "dsPrincipleLayoutDont",
            demo: (
              <Surface className="w-full space-y-1 p-3">
                <p className="type-meta">{t("designSystemSamplePeople")}</p>
                {rows.map((person) => (
                  <Surface key={person.id} className="px-2 py-2 text-sm">
                    {person.name}
                  </Surface>
                ))}
              </Surface>
            ),
          },
        },
      ]}
    />
  );
}

function FeedbackExamples() {
  const { t } = useLocale();
  return (
    <DoDont
      items={[
        {
          do: {
            text: "dsPrincipleFeedbackDo",
            demo: (
              <div className="h-28 w-full transform-gpu [--cookie-notice-inset:0px]">
                <StaleDataNotice onRetry={() => {}} />
              </div>
            ),
          },
          dont: {
            text: "dsPrincipleFeedbackDont",
            demo: (
              <Alert variant="destructive" className="w-full">
                <AlertTitle>{t("designSystemSampleVague")}</AlertTitle>
              </Alert>
            ),
          },
        },
      ]}
    />
  );
}

export function PrinciplesPage() {
  return (
    <div className="space-y-8">
      {PRINCIPLES.map((principle) => (
        <DocSection key={principle.id} id={principle.id} title={principle.title}>
          <Rules rules={principle.rules} />
          {principle.id === "layout" && <LayoutExamples />}
          {principle.id === "feedback" && <FeedbackExamples />}
        </DocSection>
      ))}
    </div>
  );
}
