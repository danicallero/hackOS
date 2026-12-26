"use client";

import { type ScheduleTextField, savedScheduleTexts } from "@hackos/shared/schedule-form";
import { postponeTranslations, shouldOfferTranslations } from "@hackos/shared/translation";
import { useRef, useState } from "react";
import { TranslationReview } from "@/components/common/translation-review";
import { useTranslationAvailable } from "@/hooks/use-translation-available";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  applyReviewedTexts,
  contentFieldLabel,
  type ReviewText,
  translationsApi,
} from "@/lib/translations";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

const POSTPONED_KEY = "hackos-translations-postponed";

/** Storage can be blocked: then it only asks again. */
function readPostponed(): string | null {
  try {
    return localStorage.getItem(POSTPONED_KEY);
  } catch {
    return null;
  }
}

/** H50: once an activity is saved, offers the languages it lacks. The form is closed by then. */
export function useSavedTranslationReview(onApproved: () => void) {
  const { t } = useLocale();
  const available = useTranslationAvailable();
  const [subject, setSubject] = useState<{ id: string; texts: ReviewText[] } | null>(null);
  const presence = useOverlayPresence(subject);
  const left = useRef<Record<string, ReviewText["values"]>>({});

  function offer(item: PublicScheduleItem) {
    const id = String(item.id);
    const texts = savedScheduleTexts(item).map((text) => ({
      ...text,
      label: t(contentFieldLabel(text.key satisfies ScheduleTextField) satisfies MessageKey),
      detectSource: true,
    }));
    if (!available || !shouldOfferTranslations(readPostponed(), id, texts)) return;
    left.current = Object.fromEntries(texts.map((text) => [text.key, text.values]));
    setSubject({ id, texts });
  }

  function close(id: string) {
    setSubject(null);
    const texts = Object.entries(left.current).map(([key, values]) => ({ key, values }));
    try {
      localStorage.setItem(POSTPONED_KEY, postponeTranslations(readPostponed(), id, texts));
    } catch {
      // Same as above.
    }
  }

  const shown = presence.value;
  return {
    offer,
    panel: shown && (
      <TranslationReview
        key={presence.key}
        open={presence.open}
        onOpenChange={(open) => !open && close(shown.id)}
        title={t("translationsTitle")}
        texts={shown.texts}
        canSuggest
        keepsWritten
        saved
        onApprove={async (approved) => {
          await translationsApi.approve({
            type: "schedule",
            id: shown.id,
            changes: approved.map(({ key, text, ...change }) => ({
              ...change,
              field: key,
              targetText: text,
            })),
          });
          left.current = applyReviewedTexts(left.current, approved);
          onApproved();
        }}
      />
    ),
  };
}
