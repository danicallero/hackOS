"use client";

import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { audienceOrNone, sameAudience } from "@/lib/campaign-audience";
import {
  contentOf,
  draftFits,
  type EmailDraftContent,
  emailChanges,
  sameDraft,
  sameEmail,
  sameFiles,
} from "@/lib/campaign-deliveries";
import { LANGS } from "@/lib/i18n";
import { type DraftRules, useRevisionDraft } from "./use-revision-draft";

const BLANK: CampaignEmailContent = { subject: "", preheader: null, format: "markdown", body: "" };

const RULES: DraftRules<EmailDraftContent> = {
  contentOf,
  same: sameDraft,
  afterSave: (now, sent, saved) => {
    const email = LANGS.map((language) => [
      language,
      (sameEmail(now.email[language], sent.email[language]) ? saved : now).email[language],
    ]);
    return {
      email: Object.fromEntries(email),
      files: sameFiles(now.files, sent.files) ? saved.files : now.files,
      audience: sameAudience(now.audience, sent.audience) ? saved.audience : now.audience,
    };
  },
};

export function useEmailDraft(latest: CampaignDeliveryDetail) {
  const { change, ...draft } = useRevisionDraft(latest, RULES);
  const { content, base } = draft;
  const setEmail = (language: Language, own: CampaignEmailContent | undefined) =>
    change(({ email }) => ({ email: { ...email, [language]: own } }));

  return {
    ...draft,
    /** Whether the API would store it. */
    fits: draftFits(content),
    changes: () => emailChanges(contentOf(base), content),
    write: (language: Language, part: Partial<CampaignEmailContent>) =>
      change(({ email }) => ({
        email: { ...email, [language]: { ...(email[language] ?? BLANK), ...part } },
      })),
    addLanguage: (language: Language, copied: CampaignEmailContent = BLANK) =>
      setEmail(language, copied),
    removeLanguage: (language: Language) => setEmail(language, undefined),
    attach: (file: CampaignAsset) =>
      change(({ files }) => ({
        files: files.some(({ id }) => id === file.id) ? files : [...files, file],
      })),
    detach: (assetId: number) =>
      change(({ files }) => ({ files: files.filter(({ id }) => id !== assetId) })),
    aimAt: (audience: CampaignAudience) => change(() => ({ audience: audienceOrNone(audience) })),
  };
}

export type EmailDraft = ReturnType<typeof useEmailDraft>;
