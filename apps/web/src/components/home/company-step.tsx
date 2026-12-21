"use client";

import { useCompanyPending } from "@/app/(app)/enterprises/[id]/company-data";
import type { useNextSteps } from "@/hooks/use-next-steps";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { textForDisplay } from "@/lib/challenges";
import { deadlineText, nextPending } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";
import { NextStepsSection } from "./next-steps-section";

/** H73: a representative of one company finds the next thing it needs on Home, and opens it. */
export function ForYouSection({ next }: { next: ReturnType<typeof useNextSteps> }) {
  const companyId = useOwnCompanyId();
  return companyId === null ? (
    <NextStepsSection next={next} />
  ) : (
    <WithCompany next={next} companyId={companyId} />
  );
}

function WithCompany({
  next,
  companyId,
}: {
  next: ReturnType<typeof useNextSteps>;
  companyId: number;
}) {
  const { t, language } = useLocale();
  const { items } = useCompanyPending(companyId, false);
  const step = nextPending(items);
  const deadline = step ? deadlineText(step.dueDate, t, language) : undefined;
  const company = step
    ? {
        key: "company",
        title:
          "key" in step.name
            ? t(step.name.key)
            : textForDisplay(step.name.text, language) || t("untitledChallenge"),
        detail: deadline
          ? t("homeStepWithDeadline", { step: t(step.status, step.statusVars), deadline })
          : t(step.status, step.statusVars),
        href: step.href,
        action: "complete" as const,
      }
    : null;
  return <NextStepsSection next={next} company={company} />;
}
