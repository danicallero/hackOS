"use client";

import { campaignSentText, campaignTextLength } from "@hackos/shared/campaign-networks";
import type {
  CampaignChannel,
  CampaignDeliveryProblem,
  CampaignPlacement,
  CampaignPost,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useId } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageSection } from "@/components/common/page-section";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText, apiReasonText } from "@/lib/api-error-text";
import { NETWORK, PLACEMENT, UNUSABLE_CHANNEL } from "@/lib/campaign-delivery-copy";
import { channelsKey, placementRule, placementsOf, publicationsApi } from "@/lib/campaign-posts";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { TextLength } from "../../text-length";
import { FieldProblems } from "./field-problems";
import { MentionField } from "./mention-field";
import { ThreadFields } from "./thread-fields";
import type { PostDraft } from "./use-post-draft";

type Problems = readonly CampaignDeliveryProblem[];

const having = (problems: Problems, ...reasons: CampaignDeliveryProblem["reason"][]) =>
  problems.filter(({ reason }) => reasons.includes(reason));

export function PostForm({ draft, problems }: { draft: PostDraft; problems: Problems }) {
  const { t } = useLocale();
  const { post } = draft.content;
  return (
    <PageSection prominent title={t("campaignPostContent")}>
      <div className="grid gap-4">
        <ChannelField draft={draft} problems={problems} />
        {post && <PostFields post={post} draft={draft} problems={problems} />}
      </div>
    </PageSection>
  );
}

function ChannelField({ draft, problems }: { draft: PostDraft; problems: Problems }) {
  const { t, language } = useLocale();
  const id = useId();
  const channels = useServerResource(channelsKey, (signal) => publicationsApi.channels(signal));
  const chosen = draft.content.post?.channel;
  const connected = channels.data?.items ?? [];
  const isListed = connected.some((channel) => channel.id === chosen?.id);
  const options: (CampaignPost["channel"] & Partial<CampaignChannel>)[] =
    chosen && !isListed ? [chosen, ...connected] : connected;
  const wrong = having(problems, "channel_missing", "channel_disconnected");

  function choose(channelId: string) {
    const next = options.find((channel) => channel.id === channelId);
    if (!next) return;
    draft.postOn(next, language);
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id} required>
        {t("campaignPostChannel")}
      </Label>
      {channels.error !== null && (
        <ContextualError
          message={apiErrorText(channels.error, t, t("couldNotLoadCampaignChannels"))}
          error={channels.error}
          onRetry={() => void channels.reload()}
          retrying={channels.loading}
        />
      )}
      <Select value={chosen?.id ?? ""} disabled={options.length === 0} onValueChange={choose}>
        <SelectTrigger
          id={id}
          className="w-full sm:w-96"
          aria-required
          aria-invalid={wrong.length > 0 || undefined}
          aria-describedby={`${id}-note`}
        >
          <SelectValue placeholder={t("campaignPostChooseChannel")} />
        </SelectTrigger>
        <SelectContent>
          {options.map(({ id: channelId, network, name, status }) => (
            <SelectItem key={channelId} value={channelId}>
              {status === "needs_reconnection"
                ? t(UNUSABLE_CHANNEL[network], { name: `${NETWORK[network]}: ${name}` })
                : `${NETWORK[network]}: ${name}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div id={`${id}-note`} className="grid gap-1 type-meta">
        <FieldProblems problems={wrong} />
        {channels.data?.unavailable.map(({ networks, code, variable }) => (
          <Hint key={networks.join()}>
            {`${networks.map((network) => NETWORK[network]).join(", ")}: ${apiReasonText(code, t, { variable })}`}
          </Hint>
        ))}
        {channels.data && options.length === 0 && <Hint>{t("campaignPostNoChannels")}</Hint>}
      </div>
    </div>
  );
}

function PostFields({
  post,
  draft,
  problems,
}: {
  post: CampaignPost;
  draft: PostDraft;
  problems: Problems;
}) {
  const { t } = useLocale();
  const id = useId();
  const { network } = post.channel;
  const placements = placementsOf(network);
  const max = placementRule(post)?.maxText ?? 0;
  const wrongText = having(problems, "text_too_long", "text_not_shown");
  return (
    <>
      <div className="flex flex-wrap gap-4">
        {placements.length > 1 && (
          <div className="grid w-full gap-2 sm:w-46">
            <Label htmlFor={`${id}-placement`}>{t("campaignPostPlacement")}</Label>
            <Select
              value={post.placement}
              onValueChange={(placement) =>
                draft.write({ placement: placement as CampaignPlacement })
              }
            >
              <SelectTrigger id={`${id}-placement`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {placements.map((placement) => (
                  <SelectItem key={placement} value={placement}>
                    {t(PLACEMENT[placement])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid w-full gap-2 sm:w-46">
          <Label htmlFor={`${id}-language`}>{t("language")}</Label>
          <Select
            value={post.language}
            onValueChange={(language) => draft.write({ language: language as Language })}
          >
            <SelectTrigger id={`${id}-language`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGS.map((language) => (
                <SelectItem key={language} value={language}>
                  {languageName(language)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {post.thread && (
        <ThreadFields
          thread={post.thread}
          channelId={post.channel.id}
          draft={draft}
          problems={problems}
        />
      )}
      {(max > 0 || post.text) && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-text`}>{t("campaignEmailBody")}</Label>
          <Textarea
            id={`${id}-text`}
            lang={post.language}
            className="min-h-40 max-h-[60vh]"
            aria-invalid={wrongText.length > 0 || undefined}
            aria-describedby={`${id}-text-note`}
            value={post.text}
            onChange={(event) => draft.write({ text: event.target.value })}
          />
          <div id={`${id}-text-note`} className="grid gap-1 type-meta">
            <FieldProblems problems={wrongText} />
            {max > 0 && (
              <TextLength
                length={campaignTextLength(
                  network,
                  campaignSentText({ ...post, text: post.text.trim() }),
                )}
                max={max}
              />
            )}
          </div>
        </div>
      )}
      {network === "discord" && <MentionField post={post} draft={draft} problems={problems} />}
    </>
  );
}
