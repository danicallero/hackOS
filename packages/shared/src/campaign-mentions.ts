import type { CampaignMention, CampaignNetwork } from "./campaigns.js";

/** A LinkedIn account named inside the text, unlike who is notified in Discord (#1420). */
export const CAMPAIGN_ACCOUNT_KINDS = ["company", "member"] as const;

export type CampaignAccountKind = (typeof CAMPAIGN_ACCOUNT_KINDS)[number];

export const isAccountMention = <Mention extends Pick<CampaignMention, "kind">>(
  mention: Mention,
): mention is Mention & { kind: CampaignAccountKind } =>
  CAMPAIGN_ACCOUNT_KINDS.some((kind) => kind === mention.kind);

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface CampaignTextPart<Mention> {
  text: string;
  /** The account that this part, `@` and its name, links to. */
  mention?: Mention;
}

/** The text cut where it names one of the accounts, each written as `@` and its exact name. */
export function campaignTextParts<Mention extends Pick<CampaignMention, "kind" | "name">>(
  text: string,
  mentions: readonly Mention[] = [],
): CampaignTextPart<Mention>[] {
  const accounts = new Map<string, Mention>();
  for (const mention of mentions) {
    if (isAccountMention(mention) && !accounts.has(mention.name)) {
      accounts.set(mention.name, mention);
    }
  }
  if (accounts.size === 0) return text ? [{ text }] : [];
  // The longest first, so "@Acme Spain" is not read as "@Acme".
  const names = [...accounts.keys()].sort((left, right) => right.length - left.length);
  const named = new RegExp(
    `(?<![\\p{L}\\p{N}_])@(${names.map(escapeRe).join("|")})(?![\\p{L}\\p{N}_])`,
    "gu",
  );
  const parts: CampaignTextPart<Mention>[] = [];
  let from = 0;
  for (const match of text.matchAll(named)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ text: match[0], mention: accounts.get(match[1] ?? "") });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** Without the accounts that the text no longer names. */
export function mentionsWrittenIn<Mention extends Pick<CampaignMention, "kind" | "name">>(
  text: string,
  mentions: readonly Mention[] = [],
): Mention[] {
  const written = new Set(campaignTextParts(text, mentions).map(({ mention }) => mention));
  return mentions.filter((mention) => !isAccountMention(mention) || written.has(mention));
}

const LINKEDIN_PATH = /^\/(in|company|school|showcase)\/([^/]+)/;

function linkOf(input: string): URL | null {
  const value = input.trim();
  const address = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return URL.canParse(address) ? new URL(address) : null;
}

const isAt = ({ hostname }: URL, domain: string) =>
  hostname === domain || hostname.endsWith(`.${domain}`);

/** The address of a LinkedIn person or page as the provider reads it, or null when it is not one. */
export function linkedinAccountUrl(input: string): string | null {
  const url = linkOf(input);
  const [, section, name] = (url && LINKEDIN_PATH.exec(url.pathname)) ?? [];
  if (!url || !name || !isAt(url, "linkedin.com")) return null;
  // Schools and showcase pages are companies with another address.
  return `https://www.linkedin.com/${section === "in" ? "in" : "company"}/${name}`;
}

const HANDLES: Partial<Record<CampaignNetwork, { domains: string[]; handle: RegExp }>> = {
  instagram: { domains: ["instagram.com"], handle: /^\/([\w.]{1,30})\/?$/ },
  x: { domains: ["x.com", "twitter.com"], handle: /^\/(\w{1,15})\/?$/ },
};

/** Where `@` and the handle are enough, the handle in the address of a profile. */
export function handleInLink(network: CampaignNetwork, input: string): string | null {
  const rule = HANDLES[network];
  const url = linkOf(input);
  if (!rule || !url || !rule.domains.some((domain) => isAt(url, domain))) return null;
  return rule.handle.exec(url.pathname)?.[1] ?? null;
}
