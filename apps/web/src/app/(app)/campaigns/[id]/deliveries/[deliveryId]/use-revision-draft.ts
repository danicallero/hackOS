"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useState } from "react";

export interface DraftRules<Content> {
  contentOf: (delivery: CampaignDeliveryDetail) => Content;
  same: (left: Content, right: Content) => boolean;
  /** What the person changed between `from` and `to`, on top of `latest`. */
  rebase: (from: Content, to: Content, latest: Content) => Content;
}

/**
 * What the person is writing, over the revision they started from. A newer one is taken only while
 * it does not touch their text: an approval or another name, or anything if they wrote nothing.
 * Otherwise `conflict` is true and their text stays.
 */
export function useRevisionDraft<Content>(
  latest: CampaignDeliveryDetail,
  { contentOf, same, rebase }: DraftRules<Content>,
) {
  const [draft, setDraft] = useState({ base: latest, content: contentOf(latest), round: 0 });
  const { base, content } = draft;
  const dirty = !same(content, contentOf(base));
  const isNewer = latest.revision > base.revision;
  const over = (onto: CampaignDeliveryDetail) => rebase(contentOf(base), content, contentOf(onto));
  const takesTheirs = !dirty || same(over(latest), contentOf(latest));
  if (isNewer && takesTheirs) setDraft({ ...draft, base: latest, content: contentOf(latest) });
  else if (isNewer && same(contentOf(base), contentOf(latest))) {
    setDraft({ ...draft, base: latest });
  }

  return {
    content,
    base,
    dirty,
    conflict: isNewer && dirty,
    /** Another one each time the text starts again, so nothing half done goes into it. */
    round: draft.round,
    /** The draft on `onto`, which is `base` unless someone else saved meanwhile. */
    over,
    change: (next: (current: Content) => Partial<Content>) =>
      setDraft((current) => ({
        ...current,
        content: { ...current.content, ...next(current.content) },
      })),
    startFrom: (delivery: CampaignDeliveryDetail) =>
      setDraft(({ round }) => ({
        base: delivery,
        content: contentOf(delivery),
        round: round + 1,
      })),
    /** What was sent takes the shape the API gave it; what was written meanwhile stays. */
    saved: (delivery: CampaignDeliveryDetail, sent: Content) =>
      setDraft((current) => ({
        ...current,
        base: delivery,
        content: rebase(sent, current.content, contentOf(delivery)),
      })),
  };
}
