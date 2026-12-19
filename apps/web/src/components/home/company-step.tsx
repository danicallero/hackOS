"use client";

import { useCompanyPending } from "@/app/(app)/enterprises/[id]/company-data";
import type { Enterprise } from "@/app/(app)/enterprises/shared";
import type { useNextSteps } from "@/hooks/use-next-steps";
import { useOwnCompanyId } from "@/hooks/use-own-company-id";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { deadlineText } from "@/lib/company-pending";
import { useLocale } from "@/lib/i18n";
import { NextStepsSection } from "./next-steps-section";

/** H73: a representative of one company finds what it still needs first on Home. */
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
  const enterprise = useServerResource(["enterprise", companyId], (signal) =>
    api.get<Enterprise>(`/api/enterprises/${companyId}`, { signal }),
  );
  const { items } = useCompanyPending(companyId, false);
  const pending = items?.filter((item) => !item.done) ?? [];
  const name = enterprise.data?.name ?? null;
  const nearest = pending
    .map((item) => item.dueDate)
    .filter((due): due is string => due !== null)
    .sort()[0];
  const company =
    pending.length > 0
      ? {
          key: "company",
          title: name
            ? t("homeCompanyPending", { name, count: pending.length })
            : t("myEnterprise"),
          detail: deadlineText(nearest ?? null, t, language),
          href: `/enterprises/${companyId}`,
          action: "myEnterprise" as const,
        }
      : null;
  return <NextStepsSection next={next} company={company} />;
}
