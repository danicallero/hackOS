"use client";

import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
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

const BLANK: CampaignEmailContent = { subject: "", preheader: null, format: "markdown", body: "" };

/** What was sent takes the shape the API gave it; what was written meanwhile stays. */
function afterSave(
  now: EmailDraftContent,
  sent: EmailDraftContent,
  saved: EmailDraftContent,
): EmailDraftContent {
  const email = LANGS.map((language) => [
    language,
    (sameEmail(now.email[language], sent.email[language]) ? saved : now).email[language],
  ]);
  return {
    email: Object.fromEntries(email),
    files: sameFiles(now.files, sent.files) ? saved.files : now.files,
    audience: sameAudience(now.audience, sent.audience) ? saved.audience : now.audience,
  };
}

/**
 * What the person is writing, over the revision they started from. A newer one is taken only while
 * it does not touch their text: an approval or another name, or anything if they wrote nothing.
 * Otherwise `conflict` is true and their text stays.
 */
export function useEmailDraft(latest: CampaignDeliveryDetail) {
  const [draft, setDraft] = useState({ base: latest, content: contentOf(latest) });
  const { base, content } = draft;
  const dirty = !sameDraft(content, contentOf(base));
  const isNewer = latest.revision > base.revision;
  const takesTheirs = !dirty || sameDraft(content, contentOf(latest));
  if (isNewer && takesTheirs) setDraft({ base: latest, content: contentOf(latest) });
  else if (isNewer && sameDraft(contentOf(base), contentOf(latest))) {
    setDraft({ base: latest, content });
  }

  const change = (next: (current: EmailDraftContent) => Partial<EmailDraftContent>) =>
    setDraft((current) => ({
      ...current,
      content: { ...current.content, ...next(current.content) },
    }));
  const setEmail = (language: Language, own: CampaignEmailContent | undefined) =>
    change(({ email }) => ({ email: { ...email, [language]: own } }));

  return {
    content,
    base,
    dirty,
    conflict: isNewer && dirty,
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
    startFrom: (delivery: CampaignDeliveryDetail) =>
      setDraft({ base: delivery, content: contentOf(delivery) }),
    saved: (delivery: CampaignDeliveryDetail, sent: EmailDraftContent) =>
      setDraft((current) => ({
        base: delivery,
        content: afterSave(current.content, sent, contentOf(delivery)),
      })),
  };
}

export type EmailDraft = ReturnType<typeof useEmailDraft>;
