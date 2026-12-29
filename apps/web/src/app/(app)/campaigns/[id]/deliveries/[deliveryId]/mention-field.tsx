"use client";

import {
  CAMPAIGN_MAX_MENTIONS,
  CAMPAIGN_MENTIONS_OF_ALL,
  type CampaignDeliveryProblem,
  type CampaignMention,
  type CampaignPost,
} from "@hackos/shared/campaigns";
import { useId, useState } from "react";
import { MultiSelect } from "@/components/common/multi-select";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useServerResource } from "@/hooks/use-server-resource";
import { channelsKey, publicationsApi } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { OnlyUrgent } from "./only-urgent";
import { FieldNote } from "./text-line";
import type { PostDraft } from "./use-post-draft";

const keyOf = ({ kind, id }: Pick<CampaignMention, "kind" | "id">) => `${kind} ${id}`;

/** Who gets a notification of the post: roles of its channel and people of the server. */
export function MentionField({
  post: { channel, mentions: chosen = [] },
  draft,
  problems,
}: {
  post: CampaignPost;
  draft: PostDraft;
  problems: readonly CampaignDeliveryProblem[];
}) {
  const { t } = useLocale();
  const id = useId();
  const [query, setQuery] = useState("");
  const channels = useServerResource(channelsKey, (signal) => publicationsApi.channels(signal));
  const search = useDebouncedSearch(query, publicationsApi.discordPeople, { minLength: 1 });
  const { roles = [], canNotifyAll } =
    channels.data?.items.find((one) => one.id === channel.id) ?? {};
  const options = new Map<
    string,
    { mention: CampaignMention; label: string; description?: string }
  >();
  for (const all of canNotifyAll ? CAMPAIGN_MENTIONS_OF_ALL : []) {
    const mention = { kind: "all" as const, id: all, name: all };
    const description = t(`campaignPostMentionDesc_${all}`);
    options.set(keyOf(mention), { mention, label: `@${all}`, description });
  }
  for (const role of roles) {
    const mention = { kind: "role" as const, ...role };
    options.set(keyOf(mention), { mention, label: `@${role.name}` });
  }
  for (const { username, ...person } of (query.trim() && search.result?.items) || []) {
    const mention = { kind: "person" as const, ...person };
    options.set(keyOf(mention), { mention, label: `@${person.name} (${username})` });
  }
  for (const mention of chosen) {
    const key = keyOf(mention);
    if (!options.has(key)) options.set(key, { mention, label: `@${mention.name}` });
  }
  const wrong = problems.filter(({ reason }) => reason === "mention_unavailable");
  const isOver = chosen.length > CAMPAIGN_MAX_MENTIONS;
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{t("campaignPostMentions")}</Label>
      <MultiSelect
        id={id}
        options={[...options].map(([value, { label, description }]) => ({
          ...{ value, label, description },
        }))}
        value={chosen.map(keyOf)}
        onChange={(keys) =>
          draft.write({ mentions: keys.flatMap((key) => options.get(key)?.mention ?? []) })
        }
        searchQuery={query}
        onSearchChange={setQuery}
        placeholder={t("campaignPostChooseMentions")}
        aria-invalid={wrong.length > 0 || isOver || undefined}
        aria-describedby={`${id}-note`}
      />
      <FieldNote id={id} problems={wrong}>
        {isOver && <Hint>{t("campaignPostTooManyMentions", { max: CAMPAIGN_MAX_MENTIONS })}</Hint>}
        {canNotifyAll === false && <Hint>{t("campaignPostCannotNotifyAll")}</Hint>}
        {search.error && <Hint>{t("couldNotSearchDiscordPeople")}</Hint>}
      </FieldNote>
      <OnlyUrgent mentions={chosen} />
    </div>
  );
}
