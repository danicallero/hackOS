"use client";

import {
  CAMPAIGN_THREAD_TITLE_MAX_LENGTH,
  type CampaignDeliveryProblem,
  type CampaignThread,
} from "@hackos/shared/campaigns";
import { useId } from "react";
import { MultiSelect } from "@/components/common/multi-select";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { channelsKey, publicationsApi } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { FieldNote, TextLine } from "./text-line";
import type { PostDraft } from "./use-post-draft";

const ABOUT_TAGS: readonly CampaignDeliveryProblem["reason"][] = [
  "too_many_tags",
  "tag_missing",
  "tag_unavailable",
];

/** The title and the tags of a post in a forum. */
export function ThreadFields({
  thread: { title, tags },
  channelId,
  draft,
  problems,
}: {
  thread: CampaignThread;
  channelId: string;
  draft: PostDraft;
  problems: readonly CampaignDeliveryProblem[];
}) {
  const { t } = useLocale();
  const id = useId();
  const channels = useServerResource(channelsKey, (signal) => publicationsApi.channels(signal));
  const forum = channels.data?.items.find((channel) => channel.id === channelId)?.forum;
  const offered = forum?.tags ?? [];
  // One that the forum no longer has stays in sight, to take it away.
  const options = [...offered, ...tags.filter((tag) => !offered.some((one) => one.id === tag.id))];
  const wrongTags = problems.filter(({ reason }) => ABOUT_TAGS.includes(reason));
  return (
    <>
      <TextLine
        id={`${id}-title`}
        label={t("campaignPostTitle")}
        value={title}
        max={CAMPAIGN_THREAD_TITLE_MAX_LENGTH}
        problems={problems.filter(({ reason }) => reason === "title_missing")}
        required
        onChange={(next) => draft.writeThread({ title: next })}
      />
      {(options.length > 0 || forum?.needsTag) && (
        <div className="grid min-w-0 gap-2">
          <Label htmlFor={`${id}-tags`} required={forum?.needsTag}>
            {t("campaignPostTags")}
          </Label>
          <MultiSelect
            id={`${id}-tags`}
            options={options.map((tag) => ({ value: tag.id, label: tag.name }))}
            value={tags.map((tag) => tag.id)}
            onChange={(ids) =>
              draft.writeThread({ tags: options.filter((tag) => ids.includes(tag.id)) })
            }
            placeholder={t("campaignPostChooseTags")}
            aria-required={forum?.needsTag || undefined}
            aria-invalid={wrongTags.length > 0 || undefined}
            aria-describedby={`${id}-tags-note`}
          />
          <FieldNote id={`${id}-tags`} problems={wrongTags}>
            {options.length === 0 && <Hint>{t("campaignPostNoTags")}</Hint>}
          </FieldNote>
        </div>
      )}
    </>
  );
}
