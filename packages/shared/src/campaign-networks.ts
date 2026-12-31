import type {
  CampaignAsset,
  CampaignDeliveryProblem,
  CampaignMention,
  CampaignNetwork,
  CampaignPlacement,
  CampaignThread,
} from "./campaigns.js";

/**
 * #1420: what each network takes, the only place with these numbers. Read on 2026-12-23; when a
 * network and the provider (Zernio) disagree, the stricter one that refuses is here. More in
 * docs/features/campaigns/social-provider.md.
 */

/** The longest text any network takes: LinkedIn's. */
export const CAMPAIGN_POST_TEXT_MAX_LENGTH = 3000;

/**
 * Instagram and X take 1,000 characters and LinkedIn 4,086.
 * https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
 * https://docs.x.com/x-api/media/metadata-create
 * https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/images-api
 */
export const CAMPAIGN_ALT_TEXT_MAX_LENGTH = 1000;

/** https://docs.discord.com/developers/resources/channel#channel-object */
const MAX_TAGS = 5;

/** Width divided by height. */
interface Proportions {
  min: number;
  max: number;
}

export interface CampaignImageRule {
  types: readonly string[];
  maxBytes: number;
  minWidth?: number;
  minHeight?: number;
  maxPixels?: number;
  proportions?: Proportions;
  hasAltText: boolean;
}

export interface CampaignVideoRule {
  /** Whether the network takes it without other files, only among them or both ways. */
  goes: "alone" | "with_others" | "either";
  maxBytes: number;
  minSeconds: number;
  maxSeconds: number;
  proportions?: Proportions;
}

export interface CampaignPlacementRule {
  /** Null when the placement shows no text. */
  maxText: number | null;
  minFiles: number;
  maxFiles: number;
  /** Of all the files together. */
  maxTotalBytes?: number;
  image: CampaignImageRule | null;
  video: CampaignVideoRule;
}

/** No page says if its MB is 1,000,000 or 1,048,576 bytes, so the smaller one. */
const MB = 1_000_000;
const JPEG_AND_PNG = ["image/jpeg", "image/png"] as const;

export const CAMPAIGN_NETWORK_RULES: Record<
  CampaignNetwork,
  Partial<Record<CampaignPlacement, CampaignPlacementRule>>
> = {
  // https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
  // PNG: https://docs.zernio.com/platforms/instagram/media.md (Instagram itself takes only JPEG).
  instagram: {
    feed: {
      maxText: 2200,
      minFiles: 1,
      // https://developers.facebook.com/docs/instagram-platform/content-publishing/
      maxFiles: 20,
      image: {
        types: JPEG_AND_PNG,
        maxBytes: 8 * MB,
        proportions: { min: 4 / 5, max: 1.91 },
        hasAltText: true,
      },
      // A lone one is always a reel. 90 seconds: https://docs.zernio.com/platforms/instagram/media.md
      video: { goes: "with_others", maxBytes: 300 * MB, minSeconds: 3, maxSeconds: 90 },
    },
    story: {
      maxText: null,
      minFiles: 1,
      maxFiles: 1,
      image: { types: JPEG_AND_PNG, maxBytes: 8 * MB, hasAltText: false },
      video: {
        goes: "alone",
        maxBytes: 100 * MB,
        minSeconds: 3,
        maxSeconds: 60,
        proportions: { min: 0.1, max: 10 },
      },
    },
    reel: {
      maxText: 2200,
      minFiles: 1,
      maxFiles: 1,
      image: null,
      video: {
        goes: "alone",
        maxBytes: 300 * MB,
        minSeconds: 3,
        maxSeconds: 15 * 60,
        proportions: { min: 0.01, max: 10 },
      },
    },
  },
  linkedin: {
    feed: {
      // https://docs.zernio.com/platforms/linkedin.md
      maxText: 3000,
      minFiles: 0,
      // https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/multiimage-post-api
      maxFiles: 20,
      image: {
        types: JPEG_AND_PNG,
        // https://docs.zernio.com/platforms/linkedin/media.md
        maxBytes: 8 * MB,
        minWidth: 552,
        minHeight: 276,
        // https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/images-api
        maxPixels: 36_152_319,
        hasAltText: true,
      },
      video: {
        goes: "alone",
        // https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api
        maxBytes: 500 * MB,
        minSeconds: 3,
        maxSeconds: 30 * 60,
        // https://docs.zernio.com/platforms/linkedin/media.md
        proportions: { min: 1 / 2.4, max: 2.4 },
      },
    },
  },
  x: {
    feed: {
      // Without X Premium. https://docs.x.com/fundamentals/counting-characters
      maxText: 280,
      minFiles: 0,
      // https://docs.x.com/x-api/posts/create-post
      maxFiles: 20,
      image: {
        // https://docs.x.com/x-api/media/introduction
        types: [...JPEG_AND_PNG, "image/webp"],
        maxBytes: 5 * MB,
        hasAltText: true,
      },
      video: {
        goes: "alone",
        // https://docs.x.com/x-api/media/quickstart/best-practices
        maxBytes: 512 * MB,
        minSeconds: 0.5,
        maxSeconds: 20 * 60,
        proportions: { min: 1 / 3, max: 3 },
      },
    },
  },
  discord: {
    feed: {
      // https://docs.discord.com/developers/resources/message#create-message
      maxText: 2000,
      minFiles: 0,
      // No page gives the number for a bot; it is what Discord lets a person attach.
      maxFiles: 10,
      maxTotalBytes: 25 * MB,
      // https://docs.discord.com/developers/reference#uploading-files
      image: { types: [...JPEG_AND_PNG, "image/webp"], maxBytes: 20 * MB, hasAltText: true },
      video: {
        goes: "either",
        maxBytes: 20 * MB,
        minSeconds: 0,
        maxSeconds: Number.POSITIVE_INFINITY,
      },
    },
  },
};

type Kind = CampaignAsset["kind"];

/** Which files can go together: the rule the provider's connector also applies. */
export function campaignFilesProblem(
  network: CampaignNetwork,
  placement: CampaignPlacement,
  kinds: readonly Kind[],
): CampaignDeliveryProblem["reason"] | null {
  const rule = CAMPAIGN_NETWORK_RULES[network][placement];
  if (!rule) return "placement_not_supported";
  if (kinds.length < rule.minFiles) return "file_missing";
  if (kinds.length > rule.maxFiles) return "too_many_files";
  if (!rule.image && kinds.includes("image")) return "reel_needs_video";
  if (!kinds.includes("video") || rule.video.goes === "either") return null;
  const isAlone = kinds.length === 1;
  if (isAlone === (rule.video.goes === "alone")) return null;
  return isAlone ? "video_needs_reel" : "video_not_alone";
}

// https://raw.githubusercontent.com/twitter/twitter-text/master/config/v3.json
const X_LINK_LENGTH = 23;
const X_SINGLE_WEIGHT = [
  [0, 4351],
  [8192, 8205],
  [8208, 8223],
  [8242, 8247],
] as const;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
const ENDS_LIKE_A_LINK = /[\p{L}\p{N}/]/u;

function weightOf(character: string): number {
  if (EMOJI.test(character)) return 2;
  let weight = 0;
  for (const symbol of character) {
    const code = symbol.codePointAt(0) as number;
    weight += X_SINGLE_WEIGHT.some(([start, end]) => code >= start && code <= end) ? 1 : 2;
  }
  return weight;
}

function weigh(text: string): number {
  let weight = 0;
  for (const { segment } of new Intl.Segmenter().segment(text)) weight += weightOf(segment);
  return weight;
}

/** X also links `example.com`; the names it knows are not here, so a word like that counts as one. */
const looksLikeDomain = (word: string) => /[\p{L}\p{N}]\.\p{L}{2}/u.test(word);

function weighWord(word: string): number {
  const start = word.toLowerCase().search(/https?:\/\//);
  if (start < 0) {
    return looksLikeDomain(word) ? Math.max(X_LINK_LENGTH, weigh(word)) : weigh(word);
  }
  let end = word.length;
  while (end > start && !ENDS_LIKE_A_LINK.test(word.charAt(end - 1))) end -= 1;
  return weigh(word.slice(0, start)) + X_LINK_LENGTH + weigh(word.slice(end));
}

/** How long a network says a text is. Never less than what the network counts. */
export function campaignTextLength(network: CampaignNetwork, text: string): number {
  if (network !== "x") return text.length;
  return text
    .normalize("NFC")
    .split(/(\s)/)
    .reduce((length, word) => length + weighWord(word), 0);
}

const MENTION: Partial<Record<CampaignMention["kind"], (id: string) => string>> = {
  all: (id) => `@${id}`,
  role: (id) => `<@&${id}>`,
  person: (id) => `<@${id}>`,
};

/**
 * Allowing one of these allows both, wherever they are in the message and even inside a word. The
 * invisible character after the @ leaves the ones of the text without effect.
 */
const WRITTEN_FOR_ALL = /@(?=everyone|here)/g;
const LINK = /(https?:\/\/[^\s<>/?#]+)([/?#][^\s<>]*)/gi;

/** That character would break a link, where the @ can be written as %40 and lead to the same page. */
const withoutEffect = (text: string) =>
  text
    .replace(LINK, (_link, site, rest) => site + rest.replace(WRITTEN_FOR_ALL, "%40"))
    .replace(WRITTEN_FOR_ALL, "@\u200b");

/** The text as it goes out: Discord only notifies who is named in it. */
export function campaignSentText({
  text,
  mentions = [],
}: {
  text: string;
  mentions?: readonly Pick<CampaignMention, "kind" | "id">[];
}): string {
  const named = mentions.flatMap(({ kind, id }) => MENTION[kind]?.(id) ?? []).join(" ");
  const notifiesAll = mentions.some(({ kind }) => kind === "all");
  const written = notifiesAll ? withoutEffect(text) : text;
  return [written, named].filter(Boolean).join("\n\n");
}

export interface CampaignPostFile
  extends Pick<
    CampaignAsset,
    "id" | "kind" | "mimeType" | "sizeBytes" | "width" | "height" | "durationMs"
  > {
  altText?: string;
}

export interface CampaignPostContent {
  network: CampaignNetwork;
  placement: CampaignPlacement;
  text: string;
  files: readonly CampaignPostFile[];
  thread?: CampaignThread;
  mentions?: readonly CampaignMention[];
}

type Reason = CampaignDeliveryProblem["reason"];

/** A size in whole pixels is never exact: 1200x628 is 1.9108, and networks take it as 1.91. */
const ROUNDING = 0.01;

function fitsProportions({ width, height }: CampaignPostFile, limits?: Proportions): boolean {
  if (!limits) return true;
  const proportion = width / height;
  return proportion >= limits.min * (1 - ROUNDING) && proportion <= limits.max * (1 + ROUNDING);
}

function fitsSize({ width, height }: CampaignPostFile, rule: CampaignImageRule): boolean {
  const { minWidth = 0, minHeight = 0, maxPixels = Number.POSITIVE_INFINITY } = rule;
  return width >= minWidth && height >= minHeight && width * height <= maxPixels;
}

function imageReasons(file: CampaignPostFile, rule: CampaignImageRule | null): Reason[] {
  // Already said about the whole post: `reel_needs_video`.
  if (!rule) return [];
  if (!rule.types.includes(file.mimeType)) return ["type_not_supported"];
  const reasons: Reason[] = [];
  if (file.sizeBytes > rule.maxBytes) reasons.push("file_too_heavy");
  if (!fitsSize(file, rule)) reasons.push("dimensions_not_supported");
  if (!fitsProportions(file, rule.proportions)) reasons.push("proportions_not_supported");
  if (file.altText && !rule.hasAltText) reasons.push("alt_text_not_supported");
  return reasons;
}

function videoReasons(file: CampaignPostFile, rule: CampaignVideoRule): Reason[] {
  const seconds = (file.durationMs ?? 0) / 1000;
  const reasons: Reason[] = [];
  if (file.sizeBytes > rule.maxBytes) reasons.push("file_too_heavy");
  if (seconds < rule.minSeconds || seconds > rule.maxSeconds) {
    reasons.push("duration_not_supported");
  }
  if (!fitsProportions(file, rule.proportions)) reasons.push("proportions_not_supported");
  if (file.altText) reasons.push("alt_text_not_supported");
  return reasons;
}

function textReason(network: CampaignNetwork, text: string, max: number | null): Reason | null {
  if (max === null) return text ? "text_not_shown" : null;
  return campaignTextLength(network, text) > max ? "text_too_long" : null;
}

function totalReason(
  files: readonly CampaignPostFile[],
  max = Number.POSITIVE_INFINITY,
): Reason | null {
  const total = files.reduce((bytes, { sizeBytes }) => bytes + sizeBytes, 0);
  return total > max ? "files_too_heavy" : null;
}

function threadReasons(thread: CampaignThread | undefined): Reason[] {
  if (!thread) return [];
  return [
    ...(thread.title ? [] : (["title_missing"] as const)),
    ...(thread.tags.length > MAX_TAGS ? (["too_many_tags"] as const) : []),
  ];
}

const ofWholePost = (reason: Reason): CampaignDeliveryProblem => ({ assetId: null, reason });

/** Everything the network would refuse, or show in another way than it was prepared. */
export function campaignPostProblems(post: CampaignPostContent): CampaignDeliveryProblem[] {
  const { network, placement, text, files, thread, mentions } = post;
  const rule = CAMPAIGN_NETWORK_RULES[network][placement];
  if (!rule) return [ofWholePost("placement_not_supported")];
  const ofThread = threadReasons(thread);
  if (files.length === 0 && !text) return [...ofThread, "empty" as const].map(ofWholePost);
  const ofPost = [
    ...ofThread,
    campaignFilesProblem(
      network,
      placement,
      files.map(({ kind }) => kind),
    ),
    textReason(network, campaignSentText({ text, mentions }), rule.maxText),
    totalReason(files, rule.maxTotalBytes),
  ].filter((reason) => reason !== null);
  return [
    ...ofPost.map(ofWholePost),
    ...files.flatMap((file) => {
      const reasons =
        file.kind === "image" ? imageReasons(file, rule.image) : videoReasons(file, rule.video);
      return reasons.map((reason) => ({ assetId: file.id, reason }));
    }),
  ];
}
