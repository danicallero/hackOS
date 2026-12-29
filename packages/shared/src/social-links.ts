/**
 * #934, #935: networks whose link is a fixed address plus a handle, so the
 * profile editors (web and mobile) show the address and only the handle is typed.
 */
export const SOCIAL_HANDLE_PREFIX: Partial<Record<string, string>> = {
  linkedin: "linkedin.com/in/",
  x: "x.com/",
  instagram: "instagram.com/",
};

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The handle part of a stored link; a pasted full address is reduced the same way. */
export function handleOf(url: string, prefix: string): string {
  const lead = "^(https?://)?(www\\.)?";
  const value = url.trim();
  const full = value.replace(new RegExp(`${lead}${escapeRe(prefix)}`, "i"), "");
  if (full !== value) return full;
  return value.replace(new RegExp(`${lead}${escapeRe(prefix.split("/")[0] ?? "")}/?`, "i"), "");
}

/** The stored link for a typed (or pasted) handle; empty when there is no handle. */
export function urlForHandle(input: string, prefix: string): string {
  const handle = handleOf(input, prefix);
  return handle ? `https://${prefix}${handle}` : "";
}

/** The address the server stores for a typed link, or null when it is not a public https one. */
export function socialUrlOf(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 200) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    const valid =
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.hostname.includes(".") &&
      url.href.length <= 300;
    return valid ? url.href : null;
  } catch {
    return null;
  }
}

/** Networks whose link is the account the person linked, never an address they typed. */
export const ACCOUNT_LINK_KINDS = ["github", "discord"] as const;
export type AccountLinkKind = (typeof ACCOUNT_LINK_KINDS)[number];

export const isAccountLink = (kind: string): kind is AccountLinkKind =>
  ACCOUNT_LINK_KINDS.some((account) => account === kind);

interface TypedLink<Kind extends string = string> {
  kind: Kind;
  url: string;
}

/** What a save sends: linked accounts are not typed, and an empty row is only a field. */
export function savedSocials<Kind extends string>(links: readonly TypedLink<Kind>[]) {
  return links
    .filter((link) => !isAccountLink(link.kind) && link.url.trim())
    .map(({ kind, url }) => ({ kind, url: url.trim() }));
}

/** Typed links the server would refuse: not a public https address, or the same one twice. */
export function invalidSocialIds(links: readonly (TypedLink & { id: string })[]): string[] {
  const seen = new Set<string>();
  return links.flatMap((link) => {
    if (isAccountLink(link.kind) || !link.url.trim()) return [];
    const url = socialUrlOf(link.url);
    if (url === null || seen.has(url)) return [link.id];
    seen.add(url);
    return [];
  });
}
