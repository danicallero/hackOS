"use client";

// H50

import {
  CONTENT_CAPABILITIES,
  type ContentType,
  CURRENT_EDITION_CONTENT,
  lacksTranslation,
  postponeTranslations,
  shouldOfferTranslations,
} from "@hackos/shared/translation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { TranslationReview, withReviewed } from "@/components/common/translation-review";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import {
  type ReviewedText,
  type ReviewText,
  reviewTextsOf,
  translationsApi,
} from "@/lib/translations";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { getViewedEdition } from "@/lib/viewed-edition";

const POSTPONED_KEY = "hackos-translations-postponed";

export interface SavedRecord {
  type: ContentType;
  id: string | number;
  /** The stored texts, under the names the approval route gives them. */
  content: object;
  /** The author's language was only assumed. */
  detectSource?: boolean;
  /** Runs after each approval, even once the screen that saved is gone. */
  onApproved: (approved: ReviewedText[]) => void;
}

type OfferTranslations = (record: SavedRecord) => void;

interface Subject extends SavedRecord {
  key: string;
  texts: ReviewText[];
}

const OfferContext = createContext<OfferTranslations>(() => undefined);

/** Offers the languages a record lacks once it is saved and its form is closed. */
export const useOfferTranslations = () => useContext(OfferContext);

/** Storage can be blocked: then it only asks again. */
function readPostponed(): string | null {
  try {
    return localStorage.getItem(POSTPONED_KEY);
  } catch {
    return null;
  }
}

/** Above the pages, because saving can close the form or move to another page. */
export function SavedTranslationReviewProvider({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const [waiting, setWaiting] = useState<Subject[]>([]);
  const [subject, setSubject] = useState<Subject | null>(null);
  const presence = useOverlayPresence(subject);
  const left = useRef<ReviewText[]>([]);

  async function consider(record: SavedRecord) {
    const { type, id, content, detectSource } = record;
    // Company representatives edit challenges and their company, but only staff approve (H44).
    if (!canAny(...CONTENT_CAPABILITIES[type])) return;
    if (CURRENT_EDITION_CONTENT.includes(type) && getViewedEdition() !== null) return;
    const key = `${type}:${id}`;
    const texts = reviewTextsOf(content, t)
      .filter(lacksTranslation)
      .map((text) => ({ ...text, detectSource }));
    if (!shouldOfferTranslations(readPostponed(), key, texts)) return;
    try {
      if (!(await translationsApi.availability()).available) return;
    } catch {
      // The record is saved: not knowing whether it can be translated is no reason to say more.
      return;
    }
    setWaiting((current) => [
      ...current.filter((item) => item.key !== key),
      { ...record, key, texts },
    ]);
  }
  const latest = useRef(consider);
  latest.current = consider;
  const offer = useCallback<OfferTranslations>((record) => void latest.current(record), []);

  useEffect(() => {
    const [next, ...others] = waiting;
    if (subject || !next) return;
    left.current = next.texts;
    setSubject(next);
    setWaiting(others);
  }, [subject, waiting]);

  function close(key: string) {
    setSubject(null);
    try {
      localStorage.setItem(POSTPONED_KEY, postponeTranslations(readPostponed(), key, left.current));
    } catch {
      // Same as in `readPostponed`.
    }
  }

  const shown = presence.value;
  return (
    <OfferContext value={offer}>
      {children}
      {shown && (
        <TranslationReview
          key={presence.key}
          open={presence.open}
          onOpenChange={(open) => !open && close(shown.key)}
          title={t("translationsTitle")}
          texts={shown.texts}
          canSuggest
          keepsWritten
          saved
          onApprove={async (approved) => {
            await translationsApi.approve({
              type: shown.type,
              id: String(shown.id),
              changes: approved.map(({ key, text, ...change }) => ({
                ...change,
                field: key,
                targetText: text,
              })),
            });
            left.current = left.current.map((text) => ({
              ...text,
              values: withReviewed(
                text.values,
                approved.filter((item) => item.key === text.key),
              ),
            }));
            shown.onApproved(approved);
          }}
        />
      )}
    </OfferContext>
  );
}
