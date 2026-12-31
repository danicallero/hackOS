"use client";

import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { audienceOrNone } from "@/lib/campaign-audience";
import {
  contentOf,
  draftFits,
  type EmailDraftContent,
  emailChanges,
  rebaseDraft,
  sameDraft,
} from "@/lib/campaign-deliveries";
import { showsImage } from "@/lib/campaign-email-body";
import { useLanguageUndo } from "../../use-language-undo";
import { type DraftRules, useRevisionDraft } from "./use-revision-draft";

/** An email nobody has started. */
export const BLANK: CampaignEmailContent = {
  subject: "",
  preheader: null,
  format: "markdown",
  body: "",
};

const RULES: DraftRules<EmailDraftContent> = { contentOf, same: sameDraft, rebase: rebaseDraft };

export function useEmailDraft(latest: CampaignDeliveryDetail) {
  const { change, over, startFrom, ...draft } = useRevisionDraft(latest, RULES);
  const languageUndo = useLanguageUndo();
  const { content } = draft;
  const setEmail = (language: Language, own: CampaignEmailContent | undefined) =>
    change(({ email }) => ({ email: { ...email, [language]: own } }));

  function removeLanguage(language: Language) {
    const own = content.email[language];
    if (!own) return;
    const shown = content.files.filter(({ id }) => showsImage(own.body, id));
    setEmail(language, undefined);
    languageUndo.offer(language, () =>
      change(({ email, files }) => {
        if (email[language]) return {};
        const detached = shown.filter(({ id }) => !files.some((file) => file.id === id));
        return { email: { ...email, [language]: own }, files: [...files, ...detached] };
      }),
    );
  }

  return {
    ...draft,
    /** Whether the API would store it. */
    fits: draftFits(content),
    changes: (onto: CampaignDeliveryDetail) => emailChanges(contentOf(onto), over(onto)),
    write: (language: Language, part: Partial<CampaignEmailContent>) =>
      change(({ email }) => ({
        email: { ...email, [language]: { ...(email[language] ?? BLANK), ...part } },
      })),
    addLanguage: (language: Language, copied: CampaignEmailContent = BLANK) => {
      languageUndo.forget();
      setEmail(language, copied);
    },
    removeLanguage,
    attach: (file: CampaignAsset) =>
      change(({ files }) => ({
        files: files.some(({ id }) => id === file.id) ? files : [...files, file],
      })),
    detach: (assetId: number) =>
      change(({ files }) => ({ files: files.filter(({ id }) => id !== assetId) })),
    aimAt: (audience: CampaignAudience) => change(() => ({ audience: audienceOrNone(audience) })),
    startFrom: (delivery: CampaignDeliveryDetail) => {
      languageUndo.forget();
      startFrom(delivery);
    },
  };
}

export type EmailDraft = ReturnType<typeof useEmailDraft>;
