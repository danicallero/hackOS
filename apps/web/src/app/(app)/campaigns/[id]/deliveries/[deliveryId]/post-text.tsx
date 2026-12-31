"use client";

import {
  handleInLink,
  isAccountMention,
  linkedinAccountUrl,
  mentionsWrittenIn,
} from "@hackos/shared/campaign-mentions";
import { campaignSentText, campaignTextLength } from "@hackos/shared/campaign-networks";
import {
  CAMPAIGN_MAX_MENTIONS,
  type CampaignDeliveryProblem,
  type CampaignMention,
  type CampaignPost,
} from "@hackos/shared/campaigns";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { optionRow } from "@/components/ui/option-row";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { apiErrorText } from "@/lib/api-error-text";
import { publicationsApi } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TextLength } from "../../text-length";
import { FieldProblems } from "./field-problems";
import type { PostDraft } from "./use-post-draft";

/** What follows an `@` up to the caret: a link, or up to three words of a name. */
const BEING_NAMED = /(?:^|[\s(])@((?:https?:\/\/\S+)|[^\s@]+(?: [^\s@]+){0,2})$/;

interface Suggestion {
  key: string;
  /** What the text says after the `@`. */
  name: string;
  /** Only where the network needs more than the handle. */
  mention?: CampaignMention;
}

function useSuggestions({ channel, mentions = [] }: CampaignPost, query: string) {
  const isLinkedin = channel.network === "linkedin";
  const isChosen = mentions.some(({ name }) => name === query);
  const search = useDebouncedSearch(
    query,
    (q, signal) =>
      publicationsApi.accounts(channel.id, q, signal).then(
        ({ items }) => ({ q, items, error: null as unknown }),
        (error: unknown) => ({ q, items: [] as CampaignMention[], error }),
      ),
    { enabled: isLinkedin && !isChosen, minLength: 2 },
  );
  const found = query && !isChosen && search.result?.q === query ? search.result : null;
  const handle = handleInLink(channel.network, query);
  const options: Suggestion[] = handle
    ? [{ key: handle, name: handle }]
    : (found?.items ?? []).map((mention) => ({ key: mention.id, name: mention.name, mention }));
  const isLink = isLinkedin && linkedinAccountUrl(query) !== null;
  return {
    options,
    error: found?.error ?? null,
    isSearching: isLink && !found,
    isMissing: isLink && found?.items.length === 0 && !found.error,
  };
}

/** The text of a post, where `@` names an account of its network. */
export function PostText({
  post,
  draft,
  problems,
  max,
}: {
  post: CampaignPost;
  draft: PostDraft;
  problems: readonly CampaignDeliveryProblem[];
  max: number;
}) {
  const { t } = useLocale();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const caretAfter = useRef<number | null>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [hasFocus, setHasFocus] = useState(false);
  const { text, channel, mentions = [] } = post;
  const query = BEING_NAMED.exec(text.slice(0, caret))?.[1] ?? "";
  const { options, error, isSearching, isMissing } = useSuggestions(post, query);
  const isOpen = hasFocus && options.length > 0 && closedFor !== query;
  const current = Math.min(active, options.length - 1);
  const linked = mentionsWrittenIn(text, mentions).filter(isAccountMention);

  useLayoutEffect(() => {
    if (caretAfter.current === null) return;
    field.current?.setSelectionRange(caretAfter.current, caretAfter.current);
    caretAfter.current = null;
  });

  function choose({ name, mention }: Suggestion) {
    const start = caret - query.length;
    const after = text.slice(caret);
    const written = /^[\s.,;:!?)]/.test(after) ? name : `${name} `;
    caretAfter.current = start + written.length;
    setCaret(caretAfter.current);
    draft.write({
      text: text.slice(0, start) + written + after,
      ...(mention && {
        mentions: [...mentions.filter((one) => one.id !== mention.id), mention],
      }),
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    const chosen = options[current];
    if (!isOpen || !chosen || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + options.length) % options.length);
    } else if (event.key === "Enter" || event.key === "Tab") choose(chosen);
    else if (event.key === "Escape") setClosedFor(query);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("campaignEmailBody")}</Label>
      <Popover open={isOpen}>
        <PopoverAnchor asChild>
          <Textarea
            ref={field}
            id={id}
            lang={post.language}
            className="min-h-40 max-h-[60vh]"
            aria-invalid={problems.length > 0 || linked.length > CAMPAIGN_MAX_MENTIONS || undefined}
            aria-describedby={`${id}-note`}
            aria-autocomplete="list"
            aria-controls={isOpen ? `${id}-options` : undefined}
            aria-activedescendant={isOpen ? `${id}-option-${current}` : undefined}
            value={text}
            onChange={(event) => {
              setCaret(event.target.selectionStart);
              setActive(0);
              setClosedFor(null);
              draft.write({ text: event.target.value });
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onFocus={() => setHasFocus(true)}
            onBlur={() => setHasFocus(false)}
            onKeyDown={onKeyDown}
          />
        </PopoverAnchor>
        <PopoverContent
          id={`${id}-options`}
          role="listbox"
          aria-label={t("campaignPostAccounts")}
          align="start"
          className="p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <div
              key={option.key}
              id={`${id}-option-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === current}
              className={cn(optionRow, index === current && "bg-accent")}
              onPointerMove={() => setActive(index)}
              // The text keeps the focus, so the person goes on writing.
              onPointerDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
            >
              <span className="truncate">@{option.name}</span>
            </div>
          ))}
        </PopoverContent>
      </Popover>
      <div id={`${id}-note`} className="grid gap-1 type-meta">
        <FieldProblems problems={problems} />
        {max > 0 && (
          <TextLength
            length={campaignTextLength(
              channel.network,
              campaignSentText({ ...post, text: text.trim() }),
            )}
            max={max}
          />
        )}
        {channel.network === "linkedin" && linked.length === 0 && (
          <Hint>{t("campaignPostAccountHint")}</Hint>
        )}
        {linked.length > 0 && (
          <p className="wrap-anywhere">
            {t("campaignPostLinksTo", { names: linked.map(({ name }) => name).join(", ") })}
          </p>
        )}
        {linked.length > CAMPAIGN_MAX_MENTIONS && (
          <Hint>{t("campaignPostTooManyMentions", { max: CAMPAIGN_MAX_MENTIONS })}</Hint>
        )}
        <div role="status">
          {isSearching && t("searchingEllipsis")}
          {isMissing && t("campaignPostAccountNotFound")}
          {error !== null && apiErrorText(error, t, t("couldNotFindCampaignAccount"))}
        </div>
      </div>
    </div>
  );
}
