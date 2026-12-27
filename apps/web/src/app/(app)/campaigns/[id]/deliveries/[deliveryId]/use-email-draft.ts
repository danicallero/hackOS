"use client";

import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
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
import { LANGS } from "@/lib/i18n";
import { useLanguageUndo } from "../../use-language-undo";

const BLANK: CampaignEmailContent = { subject: "", preheader: null, format: "markdown", body: "" };

/**
 * What the person is writing, over the revision they started from. A newer one is taken only while
 * it does not touch their text: an approval or another name, or anything if they wrote nothing.
 * Otherwise `conflict` is true and their text stays.
 */
export function useEmailDraft(latest: CampaignDeliveryDetail) {
  const [draft, setDraft] = useState({ base: latest, content: contentOf(latest), round: 0 });
  const languageUndo = useLanguageUndo();
  const { base, content } = draft;
  const dirty = !sameDraft(content, contentOf(base));
  const isNewer = latest.revision > base.revision;
  const takesTheirs =
    !dirty ||
    sameDraft(rebaseDraft(contentOf(base), content, contentOf(latest)), contentOf(latest));
  if (isNewer && takesTheirs) setDraft({ ...draft, base: latest, content: contentOf(latest) });
  else if (isNewer && sameDraft(contentOf(base), contentOf(latest))) {
    setDraft({ ...draft, base: latest });
  }

  const change = (next: (current: EmailDraftContent) => Partial<EmailDraftContent>) =>
    setDraft((current) => ({
      ...current,
      content: { ...current.content, ...next(current.content) },
    }));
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
    content,
    base,
    dirty,
    conflict: isNewer && dirty,
    /** Whether the API would store it. */
    fits: draftFits(content),
    /** Over `onto`, which is `base` unless someone else saved meanwhile. */
    changes: (onto: CampaignDeliveryDetail) =>
      emailChanges(contentOf(onto), rebaseDraft(contentOf(base), content, contentOf(onto))),
    /** Another one each time the text starts again, so nothing half done goes into it. */
    round: draft.round,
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
      setDraft(({ round }) => ({
        base: delivery,
        content: contentOf(delivery),
        round: round + 1,
      }));
    },
    saved: (delivery: CampaignDeliveryDetail, sent: EmailDraftContent) =>
      setDraft((current) => ({
        ...current,
        base: delivery,
        content: rebaseDraft(sent, current.content, contentOf(delivery)),
      })),
  };
}

export type EmailDraft = ReturnType<typeof useEmailDraft>;
