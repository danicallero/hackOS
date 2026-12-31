"use client";

import { campaignTextParts, isAccountMention } from "@hackos/shared/campaign-mentions";
import type { CampaignPost } from "@hackos/shared/campaigns";
import { NETWORK, PLACEMENT } from "@/lib/campaign-delivery-copy";
import { placementsOf } from "@/lib/campaign-posts";
import { languageName, useLocale } from "@/lib/i18n";

/** What the post says and where, only to read. */
export function PostContent({ post }: { post: CampaignPost }) {
  const { t } = useLocale();
  const { channel, placement, language, text, thread, mentions = [] } = post;
  const notified = mentions.filter((mention) => !isAccountMention(mention));
  const isOnlyPlacement = placementsOf(channel.network).length === 1;
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap gap-x-3 gap-y-1 type-meta">
        <span>{`${NETWORK[channel.network]}: ${channel.name}`}</span>
        {!isOnlyPlacement && <span>{t(PLACEMENT[placement])}</span>}
        <span>{languageName(language)}</span>
        {thread && thread.tags.length > 0 && (
          <span>{thread.tags.map(({ name }) => name).join(", ")}</span>
        )}
      </p>
      {thread?.title && (
        <p lang={language} className="type-subheading wrap-anywhere">
          {thread.title}
        </p>
      )}
      {text && (
        <p lang={language} className="text-sm whitespace-pre-wrap wrap-anywhere">
          {campaignTextParts(text, mentions).map((part, index) =>
            part.mention ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text only change together.
              <strong key={index} className="font-semibold">
                {part.text}
              </strong>
            ) : (
              part.text
            ),
          )}
        </p>
      )}
      {notified.length > 0 && (
        <p className="text-sm wrap-anywhere">
          {t("campaignPostNotifies", { names: notified.map(({ name }) => `@${name}`).join(", ") })}
        </p>
      )}
    </div>
  );
}
