import { type SavedScheduleItem, savedScheduleTexts } from "@hackos/shared/schedule-form";
import {
  lacksTranslation,
  postponeTranslations,
  shouldOfferTranslations,
  TranslationDrafts,
} from "@hackos/shared/translation";
import { usePathname } from "expo-router";
import Storage from "expo-sqlite/kv-store";
import { useRef, useState } from "react";
import { activityTint } from "@/components/activity-hero";
import { TranslationReviewSheet } from "@/components/translation-review-sheet";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  approveScheduleTranslations,
  fetchTranslationAvailability,
  type ReviewText,
} from "@/lib/translations";

const POSTPONED_KEY = "hackos:translations:postponed";

const FIELD_LABELS = {
  title: "scheduleTitleLabel",
  location: "scheduleLocationLabel",
  description: "scheduleDescriptionLabel",
} as const satisfies Record<string, MessageKey>;

type SavedActivity = SavedScheduleItem & { id: number; type: string | null };

/**
 * H50: once an activity is saved, offers the languages it lacks. It belongs to the screen that
 * opened the form, because the form is gone by then.
 */
export function useSavedTranslationReview(onSaved: () => void) {
  const { t } = useLocale();
  const pathname = usePathname();
  const [subject, setSubject] = useState<{ item: SavedActivity; texts: ReviewText[] } | null>(null);
  const [drafts, setDrafts] = useState(() => new TranslationDrafts());
  const left = useRef<ReviewText[]>([]);

  async function offer(item: SavedActivity) {
    const texts = savedScheduleTexts(item)
      .filter(lacksTranslation)
      .map(({ key, values }) => ({
        key,
        label: t(FIELD_LABELS[key]),
        values,
        detectSource: true,
      }));
    try {
      const postponed = await Storage.getItem(POSTPONED_KEY);
      if (!shouldOfferTranslations(postponed, String(item.id), texts)) return;
      if (!(await fetchTranslationAvailability())) return;
    } catch {
      // The activity is saved: not knowing whether it can be translated is no reason to say more.
      return;
    }
    left.current = texts;
    setDrafts(new TranslationDrafts());
    setSubject({ item, texts });
  }

  async function close(id: number) {
    setSubject(null);
    try {
      const postponed = await Storage.getItem(POSTPONED_KEY);
      await Storage.setItem(
        POSTPONED_KEY,
        postponeTranslations(postponed, String(id), left.current),
      );
    } catch (cause) {
      console.warn("Could not remember the postponed translations", cause);
    }
  }

  // On iOS the form is a route that is still leaving: a sheet pushed over it would keep it there.
  const isFormLeaving = pathname.startsWith("/form-");
  return {
    offer: (item: SavedActivity) => void offer(item),
    review:
      subject && !isFormLeaving ? (
        <TranslationReviewSheet
          key={subject.item.id}
          drafts={drafts}
          keepsWritten
          texts={subject.texts}
          tint={activityTint(subject.item.type)}
          onSave={(changes) => approveScheduleTranslations(subject.item.id, changes)}
          onApply={(approved) => {
            drafts.approve(approved);
            left.current = left.current.map((text) => ({
              ...text,
              values: {
                ...text.values,
                ...Object.fromEntries(
                  approved
                    .filter((item) => item.key === text.key)
                    .map((item) => [item.target, item.text]),
                ),
              },
            }));
            onSaved();
          }}
          onClose={() => void close(subject.item.id)}
        />
      ) : null,
  };
}
