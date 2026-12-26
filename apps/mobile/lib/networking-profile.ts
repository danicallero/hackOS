import { socialUrlOf } from "@hackos/shared/social-links";
import { apiFetch } from "./api";
import type { DirectoryEntry } from "./directory";
import { createIdempotencyKey } from "./idempotency-key";
import { jsonBody } from "./json-body";
import type { Me } from "./types";

/**
 * The public profile other attendees read after scanning the owner's badge
 * (#934, #935), as GET/PUT /api/me/public-profile. Social links share the
 * same save as the text and visibility choices; GitHub stays account-managed.
 */
export interface NetworkingProfile {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  socials: DirectoryEntry["socials"];
  headline: string | null;
  locationNote: string | null;
  bio: string | null;
  shareCv: boolean;
  cv: { filename: string; source: "application" | "upload" } | null;
  /** Stamped the first time the person shares; null means never created. */
  consentedAt: string | null;
  /** Stamped by an explicit onboarding answer, sharing or staying hidden. */
  onboardingCompletedAt?: string | null;
  /** The card exactly as people who scan the owner see it. */
  preview: DirectoryEntry;
}

/** The owner's own CV route, which `preview.cvUrl` points at while it is shared. */
export const OWN_CV_PATH = "/api/me/public-profile/cv";

export interface NetworkingDraft {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  socials: (DirectoryEntry["socials"][number] & { id: string })[];
  headline: string;
  locationNote: string;
  bio: string;
  /** Null when no CV exists: nothing to share, so it is never sent. */
  shareCv: boolean | null;
}

export const HEADLINE_MAX = 80;
export const LOCATION_MAX = 60;
export const BIO_MAX = 500;
export const SOCIALS_MAX = 6;

export function savedSocials(socials: DirectoryEntry["socials"]) {
  return socials
    .filter((link) => link.kind !== "github" && link.url.trim())
    .map((link) => ({
      kind: link.kind,
      url: link.url.trim(),
    }));
}

export const NETWORKING_PROFILE_PATH = "/networking-profile";

/** Typed links the server would refuse: not a public https address, or the same one twice. */
export function invalidSocialIds(socials: NetworkingDraft["socials"]): string[] {
  const seen = new Set<string>();
  return socials.flatMap((link) => {
    if (link.kind === "github" || !link.url.trim()) return [];
    const url = socialUrlOf(link.url);
    if (url === null || seen.has(url)) return [link.id];
    seen.add(url);
    return [];
  });
}

/** The card as others would see it once `draft` is saved. */
export function previewWithDraft(
  { preview }: NetworkingProfile,
  draft: NetworkingDraft,
  me: Pick<Me, "name" | "surname" | "image"> | null,
): DirectoryEntry {
  const initial = Array.from(me?.surname?.trim() ?? "")[0];
  const surname = draft.showSurname ? me?.surname : initial && `${initial}.`;
  return {
    ...preview,
    displayName: [me?.name, surname].filter(Boolean).join(" ") || preview.displayName,
    photoUrl: draft.showPhoto ? (me?.image ?? null) : null,
    headline: draft.headline.trim() || null,
    bio: draft.bio.trim() || null,
    locationNote: draft.locationNote.trim() || null,
    cvUrl: draft.shareCv ? OWN_CV_PATH : null,
    socials: [
      ...preview.socials.filter((link) => link.kind === "github" && draft.showGithub),
      ...savedSocials(draft.socials),
    ],
    ...(draft.showProject ? {} : { projects: [], challenges: [] }),
  };
}

/**
 * A save replaces the whole profile, so saves run one after another, and a read waits for them: the
 * editor can close with one still on its way.
 */
let lastSave: Promise<unknown> = Promise.resolve();

export async function fetchNetworkingProfile(): Promise<NetworkingProfile> {
  await lastSave;
  return apiFetch<NetworkingProfile>("/api/me/public-profile");
}

export function draftFromProfile(profile: NetworkingProfile): NetworkingDraft {
  return {
    directoryVisible: profile.directoryVisible,
    showSurname: profile.showSurname,
    showPhoto: profile.showPhoto,
    showProject: profile.showProject,
    showGithub: profile.showGithub,
    socials: profile.socials.map((link) => ({ ...link, id: createIdempotencyKey() })),
    headline: profile.headline ?? "",
    locationNote: profile.locationNote ?? "",
    bio: profile.bio ?? "",
    shareCv: profile.cv ? profile.shareCv : null,
  };
}

export function saveNetworkingProfile(
  draft: NetworkingDraft,
  idempotencyKey: string = createIdempotencyKey(),
  /** Onboarding: records the explicit answer, including a hidden profile, without implying consent. */
  completeOnboarding = false,
): Promise<NetworkingProfile> {
  const save = lastSave.then(() => putNetworkingProfile(draft, idempotencyKey, completeOnboarding));
  lastSave = save.catch(() => {});
  return save;
}

function putNetworkingProfile(
  draft: NetworkingDraft,
  idempotencyKey: string,
  completeOnboarding: boolean,
): Promise<NetworkingProfile> {
  // One half-typed address would have the server refuse the whole save.
  const invalid = invalidSocialIds(draft.socials);
  return apiFetch<NetworkingProfile>("/api/me/public-profile", {
    method: "PUT",
    ...jsonBody(
      {
        directoryVisible: draft.directoryVisible,
        showSurname: draft.showSurname,
        showPhoto: draft.showPhoto,
        showProject: draft.showProject,
        showGithub: draft.showGithub,
        headline: draft.headline.trim() || null,
        locationNote: draft.locationNote.trim() || null,
        bio: draft.bio.trim() || null,
        socials: savedSocials(draft.socials.filter((link) => !invalid.includes(link.id))),
        ...(draft.shareCv === null ? {} : { shareCv: draft.shareCv }),
        ...(completeOnboarding ? { completeOnboarding: true } : {}),
      },
      { "Idempotency-Key": idempotencyKey },
    ),
  });
}
