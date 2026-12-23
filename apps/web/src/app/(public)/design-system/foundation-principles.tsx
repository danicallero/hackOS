"use client";

import { useId } from "react";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Surface } from "@/components/ui/surface";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DocSection, DoDont } from "./doc-kit";
import { SectionCountGuideline } from "./docs-layout";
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
    id: "once",
    title: "dsPrincipleOnceTitle",
    rules: ["dsPrincipleOnce1", "dsPrincipleOnce2", "dsPrincipleOnce3", "dsPrincipleOnce4"],
  },
  {
    id: "actions",
    title: "dsPrincipleActionsTitle",
    rules: ["dsPrincipleActions1", "dsPrincipleActions2", "dsPrincipleActions3"],
  },
  {
    id: "states",
    title: "dsPrincipleStatesTitle",
    rules: [
      "dsPrincipleStates1",
      "dsPrincipleStates2",
      "dsPrincipleStates3",
      "dsPrincipleStates4",
      "dsPrincipleStates5",
    ],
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
    id: "permissions",
    title: "dsPrinciplePermissionsTitle",
    rules: ["dsPrinciplePermissions1", "dsPrinciplePermissions2"],
  },
  {
    id: "accessibility",
    title: "dsPrincipleAccessTitle",
    rules: [
      "dsPrincipleAccess1",
      "dsPrincipleAccess2",
      "dsPrincipleAccess3",
      "dsPrincipleAccess4",
      "dsPrincipleAccess5",
      "dsPrincipleAccess6",
      "dsPrincipleAccess7",
      "dsPrincipleAccess8",
    ],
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
              <Surface padding="compact" className="w-full space-y-1">
                <p className="type-meta">{t("designSystemSamplePeople")}</p>
                {rows.map((person) => (
                  <Surface key={person.id} padding="compact" className="text-sm">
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

function OnceExamples() {
  return (
    <DoDont
      items={[
        {
          do: { text: "dsPrincipleOnceDo", demo: <SectionCountGuideline /> },
          dont: { text: "dsPrincipleOnceDont", demo: <SectionCountGuideline repeated /> },
        },
      ]}
    />
  );
}

function OpenRow({ stripe = false }: { stripe?: boolean }) {
  return (
    <ul className="w-full divide-y text-sm">
      {SAMPLE_PEOPLE.slice(0, 2).map((person, index) => (
        <li
          key={person.id}
          className={cn(
            "px-3 py-2.5",
            index === 0 && (stripe ? "border-l-4 border-l-foreground bg-muted" : "bg-accent"),
          )}
        >
          {person.name}
        </li>
      ))}
    </ul>
  );
}

function StatesExamples() {
  return (
    <DoDont
      items={[
        {
          do: { text: "dsPrincipleStatesDo", demo: <OpenRow /> },
          dont: { text: "dsPrincipleStatesDont", demo: <OpenRow stripe /> },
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
                <StaleDataNotice error={null} onRetry={async () => {}} />
              </div>
            ),
          },
          dont: {
            text: "dsPrincipleFeedbackDont",
            demo: <Alert variant="destructive">{t("designSystemSampleVague")}</Alert>,
          },
        },
      ]}
    />
  );
}

function AccessibilityExamples() {
  const { t } = useLocale();
  const id = useId();
  return (
    <DoDont
      items={[
        {
          do: {
            text: "dsPrincipleAccessDo",
            demo: (
              <div className="w-full space-y-2">
                <Label htmlFor={id}>{t("email")}</Label>
                <Input id={id} type="email" autoComplete="off" />
              </div>
            ),
          },
          dont: {
            text: "dsPrincipleAccessDont",
            demo: <Input aria-label={t("email")} placeholder={t("email")} autoComplete="off" />,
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
          {principle.id === "once" && <OnceExamples />}
          {principle.id === "states" && <StatesExamples />}
          {principle.id === "feedback" && <FeedbackExamples />}
          {principle.id === "accessibility" && <AccessibilityExamples />}
        </DocSection>
      ))}
    </div>
  );
}
