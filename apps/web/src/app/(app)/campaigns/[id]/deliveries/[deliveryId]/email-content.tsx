"use client";

import type { CampaignEmailContent } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { Property, PropertyList } from "@/components/common/property-list";
import { EMAIL_FORMAT } from "@/lib/campaign-delivery-copy";
import { languageName, useLocale } from "@/lib/i18n";

/** One language of an email as it was written, to read. */
export function EmailContent({
  language,
  content,
}: {
  language: Language;
  content: CampaignEmailContent;
}) {
  const { t } = useLocale();
  return (
    <PropertyList title={languageName(language)} fold={false}>
      <Property label={t("campaignEmailSubject")}>
        <span lang={language}>{content.subject}</span>
      </Property>
      {content.preheader && (
        <Property label={t("campaignEmailPreheader")}>
          <span lang={language}>{content.preheader}</span>
        </Property>
      )}
      <Property label={t("campaignEmailFormat")}>{EMAIL_FORMAT[content.format]}</Property>
      <Property label={t("campaignEmailBody")}>
        <span lang={language} className="whitespace-pre-wrap">
          {content.body}
        </span>
      </Property>
    </PropertyList>
  );
}
