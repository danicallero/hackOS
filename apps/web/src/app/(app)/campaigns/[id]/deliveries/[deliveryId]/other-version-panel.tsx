"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { PageSection } from "@/components/common/page-section";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { DeliveryFiles } from "./delivery-files";
import { EmailAudience } from "./email-audience";
import { EmailContent } from "./email-content";

/** What someone else saved, beside the text of whoever is still writing. */
export function OtherVersionPanel({
  delivery,
  open,
  onOpenChange,
}: {
  delivery: CampaignDeliveryDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <SidePanelEditor
      open={open}
      onOpenChange={onOpenChange}
      icon={EnvelopeSimpleIcon}
      size="wide"
      title={t("campaignEmailOtherVersion")}
    >
      <div className="space-y-(--page-section-gap)">
        {LANGS.map((language) => {
          const content = delivery.email?.[language];
          return (
            content && (
              <PageSection key={language} title={languageName(language)}>
                <EmailContent language={language} content={content} />
              </PageSection>
            )
          );
        })}
        <DeliveryFiles
          title={t("campaignEmailImages")}
          files={delivery.items.map(({ asset }) => asset)}
          problems={delivery.problems}
        />
        <EmailAudience
          campaignId={delivery.campaignId}
          audience={delivery.audience ?? null}
          problems={delivery.problems}
          showsReach={false}
        />
      </div>
    </SidePanelEditor>
  );
}
