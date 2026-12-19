"use client";

import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import type { useNextSteps } from "@/hooks/use-next-steps";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, type Translate, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { NextStep } from "./next-steps";

export interface StepRow {
  key: string;
  title: string;
  detail?: string;
  href: string;
  action: MessageKey;
  urgent?: boolean;
  /** Only to look at: the person waits for someone else. */
  waiting?: boolean;
}

function deadline(at: string | null, t: Translate, language: Language) {
  return at
    ? t("homeDeadline", { date: formatEventDate(at, language, "dayMonthTime") })
    : undefined;
}

function calledRow(
  { project, challenge }: Extract<NextStep, { kind: "called" }>,
  t: Translate,
  language: Language,
): StepRow {
  const room = challenge.assignedRoomName ?? t("yourRoom");
  const challengeTitle =
    typeof challenge.title === "string"
      ? challenge.title
      : challenge.title[language] || challenge.title.en;
  return {
    key: `called-${project.id}-${challenge.id}`,
    title: t(challenge.status === "called" ? "queueGoToDoor" : "yourTurn", { room }),
    detail: t("homeCalledDetail", { project: project.name, challenge: challengeTitle }),
    href: `/my-project/${project.id}`,
    action: "openProject",
    urgent: true,
  };
}

function stepRow(
  step: NextStep,
  confirmBy: { formId: number | undefined; at: string | null },
  t: Translate,
  language: Language,
): StepRow {
  switch (step.kind) {
    case "called":
      return calledRow(step, t, language);
    case "confirm": {
      const { application_id: formId } = step.response;
      const at = confirmBy.formId === formId ? confirmBy.at : null;
      return {
        key: `confirm-${formId}`,
        title: t("youreInConfirmTitle"),
        detail: at
          ? t("deadlineLabel", { date: formatEventDate(at, language, "dayMonthTime") })
          : undefined,
        href: `/my-applications/${formId}`,
        action: "confirmPlace",
      };
    }
    case "apply": {
      const [form] = step.forms;
      const single = step.forms.length === 1;
      return {
        key: "apply",
        title: t("homeNoApplication"),
        detail: single ? deadline(form.close_at, t, language) : undefined,
        href: single ? `/my-applications/${form.id}` : "/my-applications",
        action: step.forms.every((item) => item.waitlist_enabled) ? "joinWaitlist" : "applyNow",
      };
    }
    case "submit":
      return {
        key: `submit-${step.project.id}`,
        title: t("homeProjectDraft", { name: step.project.name }),
        detail: deadline(step.deadline, t, language),
        href: `/my-project/${step.project.id}`,
        action: "projectSubmitCta",
      };
    case "draft":
    case "returned": {
      const { application_id: formId, application_name: name } = step.response;
      return {
        key: `application-${formId}`,
        title:
          step.kind === "draft" ? t("homeApplicationDraft", { name }) : t("returnedForChanges"),
        detail: deadline(step.deadline, t, language),
        href: `/my-applications/${formId}`,
        action: "continue",
      };
    }
    default: {
      const { application_id: formId, application_name: name } = step.response;
      const inReview = step.kind === "review";
      return {
        key: `application-${formId}`,
        title: inReview ? t("homeApplicationReview", { name }) : t("onWaitlistTitle"),
        detail: t(inReview ? "homeApplicationReviewDetail" : "onWaitlistDesc"),
        href: `/my-applications/${formId}`,
        action: "homeViewApplication",
        waiting: true,
      };
    }
  }
}

/** H12, H15, H20, H38: what this person has to do now; absent when nothing is pending. */
export function NextStepsSection({
  next,
  company,
}: {
  next: ReturnType<typeof useNextSteps>;
  /** What the representative's company still has to do (H73), after any call to a room. */
  company?: StepRow | null;
}) {
  const { t, language } = useLocale();
  const steps = next.steps.map((step) => stepRow(step, next.confirmBy, t, language));
  const urgent = steps.filter((row) => row.urgent);
  const rows = [...urgent, ...(company ? [company] : []), ...steps.filter((row) => !row.urgent)];
  return (
    <>
      {next.error ? (
        <ContextualError
          message={apiErrorText(next.error, t, t("homeCouldNotLoadPending"))}
          onRetry={next.retry}
        />
      ) : null}
      {rows.length > 0 && (
        <SectionCard title={t("homeForYou")} bodyClassName="py-1 sm:py-1">
          <ul className="divide-y divide-border/60">
            {rows.map((row, index) => (
              <li
                key={row.key}
                role={row.urgent ? "alert" : undefined}
                className="flex min-w-0 flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 gap-2">
                  {row.urgent && (
                    <MapPinIcon
                      aria-hidden="true"
                      weight="fill"
                      className="mt-0.5 size-5 shrink-0 text-destructive"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p
                      className={cn(
                        "wrap-anywhere text-pretty",
                        row.urgent ? "text-lg font-semibold" : "font-medium",
                      )}
                    >
                      {row.title}
                    </p>
                    {row.detail && (
                      <p className="wrap-anywhere text-pretty text-sm text-muted-foreground">
                        {row.detail}
                      </p>
                    )}
                  </div>
                </div>
                <Button
                  asChild
                  variant={index === 0 && !row.waiting ? "default" : "outline"}
                  className="w-full shrink-0 sm:w-auto"
                >
                  <Link href={row.href}>{t(row.action)}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </>
  );
}
