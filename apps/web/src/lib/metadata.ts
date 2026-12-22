// H49: page metadata and the social card must agree on title and origin.
const DEFAULT_SITE_URL = "http://localhost:3001";

const normalizeOrigin = (value: string | undefined, fallback: string) => {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  return /^https?:\/\//i.test(trimmed) ? trimmed.replace(/\/$/, "") : `https://${trimmed}`;
};

export const getSiteUrl = (fallback = DEFAULT_SITE_URL) =>
  normalizeOrigin(
    process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? process.env.WEB_DOMAIN,
    fallback,
  );

export const SITE_URL = getSiteUrl();

export const SITE_TITLE = "hackOS — Hackathon management";

export const SOCIAL_IMAGE_PATH = "/og";

/** `noimageindex` keeps images out of image search while the page stays indexable. */
export const INDEXABLE_ROBOTS = { index: true, follow: true, noimageindex: true } as const;
