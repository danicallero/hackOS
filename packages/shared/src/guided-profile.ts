import { isAccountLink, savedSocials } from "@hackos/shared/social-links";

/**
 * H55, H61: the pages of the profiles in the onboarding, on web and phone. The first is whether to
 * do it at all, and the last is the only one that publishes.
 */
export const SHARE_PARTS = ["ask", "card", "preview"] as const;
export type SharePart = (typeof SHARE_PARTS)[number];

export const MENTOR_PARTS = ["ask", "offer", "preview"] as const;
export type MentorPart = (typeof MENTOR_PARTS)[number];

/**
 * H61: both profiles together, for somebody asked about the two. Past the first page no name is
 * shared with `SHARE_PARTS`, so the page alone tells whether the person is also offering help.
 */
export const BOTH_PARTS = ["ask", "bothCard", "bothOffer", "bothPreview"] as const;
export type BothPart = (typeof BOTH_PARTS)[number];

/** The pages that `part` belongs to, out of the ways through a step. */
export function guidePath<Part extends string>(
  paths: readonly (readonly Part[])[],
  part: string | null,
): readonly Part[] {
  return paths.find((path) => path.indexOf(part as Part) > 0) ?? paths[0];
}

/** What the page of the card saves, and nothing else. */
export const CARD_FIELDS = [
  "showSurname",
  "showPhoto",
  "showProject",
  "headline",
  "bio",
  "socials",
  "showGithub",
  "showDiscord",
] as const;

/**
 * H55: what sharing a profile publishes, said before the button that does it. The gallery names a
 * member who shares even with the project hidden on the profile (H18), and speakers and company
 * representatives are listed, so their profile opens for anyone (H44, H48).
 */
export function shareFacts({
  participant,
  listed = false,
}: {
  participant: boolean;
  listed?: boolean;
}) {
  return [
    { id: "contacts", title: "shareFactContactsTitle", body: "shareFactContactsBody" },
    { id: "screens", title: "networkingNoticeScreensTitle", body: "shareFactScreensBody" },
    ...(participant
      ? [{ id: "gallery", title: "shareFactGalleryTitle", body: "shareFactGalleryBody" } as const]
      : []),
    ...(listed
      ? [{ id: "listed", title: "shareFactListedTitle", body: "shareFactListedBody" } as const]
      : []),
    { id: "off", title: "networkingNoticeOffTitle", body: "shareFactOffBody" },
  ] as const;
}

/** Whether others can open the profile without scanning the person (H44, H48). */
export const isListed = (entry: { activities?: unknown[]; enterprises?: unknown[] }): boolean =>
  Boolean(entry.activities?.length || entry.enterprises?.length);

interface Person {
  name: string | null;
  surname: string | null;
}

/** Mirrors the API's `left(btrim(surname), 1)`, which keeps astral letters whole. */
export function publicName(person: Person, showSurname: boolean): string {
  const name = (person.name ?? "").trim();
  const surname = (person.surname ?? "").trim();
  if (!surname) return name;
  return `${name} ${showSurname ? surname : `${Array.from(surname)[0]}.`}`.trim();
}

interface CardDraft<Kind extends string> {
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  showDiscord: boolean;
  shareCv: boolean | null;
  headline: string;
  bio: string;
  locationNote: string;
  socials: readonly { kind: Kind; url: string }[];
}

/** The owner's own CV route, which `preview.cvUrl` points at while it is shared. */
export const OWN_CV_PATH = "/api/me/public-profile/cv";

/** The card as others would see it once `draft` is saved. */
export function previewWithDraft<
  Kind extends string,
  Entry extends {
    displayName: string;
    socials: { kind: Kind; url: string }[];
    projects: unknown[];
    challenges: unknown[];
  },
>(
  { preview }: { preview: Entry },
  draft: CardDraft<Kind>,
  me: (Person & { image: string | null }) | null,
) {
  const shown = { github: draft.showGithub, discord: draft.showDiscord };
  return {
    ...preview,
    displayName: (me && publicName(me, draft.showSurname)) || preview.displayName,
    photoUrl: draft.showPhoto ? (me?.image ?? null) : null,
    headline: draft.headline.trim() || null,
    bio: draft.bio.trim() || null,
    locationNote: draft.locationNote.trim() || null,
    cvUrl: draft.shareCv ? OWN_CV_PATH : null,
    socials: [
      ...preview.socials.filter(({ kind }) => isAccountLink(kind) && shown[kind]),
      ...savedSocials(draft.socials),
    ],
    ...(draft.showProject ? {} : { projects: [], challenges: [] }),
  };
}
