"use client";

import type { I18nText } from "@hackos/shared/questions";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import {
  asPrizes,
  ChallengeContent,
  ChallengeRecordHeader,
} from "@/components/public/challenge-view";
import { displayText } from "@/components/public/public-types";
import { Button } from "@/components/ui/button";
import type { Challenge, Prize } from "@/lib/challenges";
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
        <EyeIcon aria-hidden="true" />
        {t("previewAction")}
      </Button>
      <SidePanelEditor open={open} onOpenChange={setOpen} title={t("previewAction")} size="wide">
        <div className="space-y-(--page-section-gap)">
          <ChallengeRecordHeader headingLevel={2} title={text(title)} enterprise={enterprise} />
          <ChallengeContent
            description={text(description)}
            criteria={text(criteria)}
            prizes={asPrizes(prizes).filter((prize) => prize.name.trim())}
          />
        </div>
      </SidePanelEditor>
    </>
  );
}
