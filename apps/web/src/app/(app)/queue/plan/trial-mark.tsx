"use client";

import { FlaskIcon } from "@phosphor-icons/react/dist/csr/Flask";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";

/** What only exists in the plan. */
export function TrialMark() {
  const { t } = useLocale();
  return (
    <StatusBadge icon={<FlaskIcon aria-hidden="true" />} className="shrink-0 type-meta">
      {t("judgingPlanTrial")}
    </StatusBadge>
  );
}
