"use client";

import type { CampaignSendLeftOutReason } from "@hackos/shared/campaigns";
import { FigureList } from "@/components/common/figure-list";
import { PageSection } from "@/components/common/page-section";
import { leftOutText } from "@/lib/campaign-audience-copy";
import { useLocale } from "@/lib/i18n";

/** People of the audience who receive nothing, by reason and never by name (H51, H54). */
export function LeftOut({
  title,
  counts,
}: {
  title: string;
  counts: Partial<Record<CampaignSendLeftOutReason, number>>;
}) {
  const { t } = useLocale();
  const reasons = (Object.entries(counts) as [CampaignSendLeftOutReason, number][]).filter(
    ([, count]) => count > 0,
  );
  if (reasons.length === 0) return null;
  return (
    <PageSection title={title}>
      <FigureList
        size="sm"
        items={reasons.map(([reason, value]) => ({
          id: reason,
          label: leftOutText(reason, t),
          value,
        }))}
      />
    </PageSection>
  );
}
