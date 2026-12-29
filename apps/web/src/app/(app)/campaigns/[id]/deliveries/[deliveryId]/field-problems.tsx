"use client";

import type { CampaignDeliveryProblem } from "@hackos/shared/campaigns";
import { FieldError } from "@/components/ui/field-error";
import { deliveryProblemText } from "@/lib/campaign-delivery-copy";
import { useLocale } from "@/lib/i18n";

export function FieldProblems({ problems }: { problems: readonly CampaignDeliveryProblem[] }) {
  const { t } = useLocale();
  return problems.map((problem) => (
    <FieldError key={problem.reason} className="pb-0">
      {deliveryProblemText(problem, t)}
    </FieldError>
  ));
}
