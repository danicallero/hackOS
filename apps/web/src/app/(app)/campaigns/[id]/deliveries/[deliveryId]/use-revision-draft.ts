"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useState } from "react";

export interface DraftRules<Content> {
  contentOf: (delivery: CampaignDeliveryDetail) => Content;
  same: (left: Content, right: Content) => boolean;
  /** What was sent takes the shape the API gave it; what was written meanwhile stays. */
  afterSave: (now: Content, sent: Content, saved: Content) => Content;
}

/**
 * What the person is writing, over the revision they started from. A newer one is taken only while
 * it does not touch their text: an approval or another name, or anything if they wrote nothing.
 * Otherwise `conflict` is true and their text stays.
 */
export function useRevisionDraft<Content>(
  latest: CampaignDeliveryDetail,
  { contentOf, same, afterSave }: DraftRules<Content>,
) {
  const [draft, setDraft] = useState({ base: latest, content: contentOf(latest) });
  const { base, content } = draft;
  const dirty = !same(content, contentOf(base));
  const isNewer = latest.revision > base.revision;
  const takesTheirs = !dirty || same(content, contentOf(latest));
  if (isNewer && takesTheirs) setDraft({ base: latest, content: contentOf(latest) });
  else if (isNewer && same(contentOf(base), contentOf(latest))) {
    setDraft({ base: latest, content });
  }

  return {
    content,
    base,
    dirty,
    conflict: isNewer && dirty,
    change: (next: (current: Content) => Partial<Content>) =>
      setDraft((current) => ({
        ...current,
        content: { ...current.content, ...next(current.content) },
      })),
    startFrom: (delivery: CampaignDeliveryDetail) =>
      setDraft({ base: delivery, content: contentOf(delivery) }),
    saved: (delivery: CampaignDeliveryDetail, sent: Content) =>
      setDraft((current) => ({
        base: delivery,
        content: afterSave(current.content, sent, contentOf(delivery)),
      })),
  };
}
