"use client";

import type { CampaignSendResults } from "@hackos/shared/campaigns";
import { FigureList } from "@/components/common/figure-list";
import { PageSection } from "@/components/common/page-section";
import { SEND_RESULTS } from "@/lib/campaign-send-copy";
import { useLocale } from "@/lib/i18n";

/** Null is no evidence, never zero: the mail service may not report at all (H52, #1420). */
export function SendResults({ results }: { results: CampaignSendResults | null }) {
  const { t } = useLocale();
  if (!results) return <p className="type-meta text-pretty">{t("campaignResultsNone")}</p>;
  return (
    <PageSection title={t("campaignResults")}>
      <FigureList
        size="sm"
        items={SEND_RESULTS.filter(([count]) => results[count] > 0 || count === "delivered").map(
          ([count, label]) => ({ id: count, label: t(label), value: results[count] }),
        )}
      />
      {results.bouncedPermanent + results.complained > 0 && (
        <p className="mt-2 type-meta text-pretty">{t("campaignResultsNoMoreEmail")}</p>
      )}
    </PageSection>
  );
}
