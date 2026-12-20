"use client";

import type { I18nText } from "@hackos/shared/questions";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { HeroBleed } from "@/components/common/hero-bleed";
import { Modal } from "@/components/common/modal";
import { PageLayout } from "@/components/common/page-layout";
import { asPrizes, ChallengeContent, ChallengeHeading } from "@/components/public/challenge-view";
import { displayText } from "@/components/public/public-types";
import { Button } from "@/components/ui/button";
import type { Challenge, Prize } from "@/lib/challenges";
import { companyAmbient } from "@/lib/company";
import { useLocale } from "@/lib/i18n";

/** H44: the public page as it would read with the editor's current, unsaved values. */
export function ChallengePreview({
  enterprise,
  title,
  description,
  criteria,
  prizes,
}: {
  enterprise: NonNullable<Challenge["enterprise"]>;
  title: I18nText;
  description: I18nText;
  criteria: I18nText;
  prizes: Prize[];
}) {
  const { t, language } = useLocale();
  // An untranslated language reads in English, as it does once saved.
  const text = (value: I18nText) => value[language]?.trim() || displayText(value, "en");
  return (
    <Modal
      title={t("previewAction")}
      trigger={
        <Button type="button" variant="ghost">
          <EyeIcon aria-hidden="true" />
          {t("previewAction")}
        </Button>
      }
    >
      {/* The app shell's canvas padding, which HeroBleed cancels. */}
      <div className="px-4 py-3 sm:px-6 md:py-6 lg:py-8">
        <HeroBleed color={null} ambient={companyAmbient(enterprise)} contentClassName="max-w-6xl">
          <ChallengeHeading title={text(title)} enterprise={enterprise} />
        </HeroBleed>
        <PageLayout className="max-w-6xl">
          <ChallengeContent
            description={text(description)}
            criteria={text(criteria)}
            prizes={asPrizes(prizes).filter((prize) => prize.name.trim())}
          />
        </PageLayout>
      </div>
    </Modal>
  );
}
