import { invalidSocialIds, savedSocials } from "@hackos/shared/social-links";
import { apiFetch } from "./api";
import type { DirectoryEntry } from "./directory";
import { createIdempotencyKey } from "./idempotency-key";
import { jsonBody } from "./json-body";

/**
 * The public profile other attendees read after scanning the owner's badge
 * (#934, #935), as GET/PUT /api/me/public-profile. Social links share the
 * same save as the text and visibility choices; GitHub and Discord stay account-managed.
 */
export interface NetworkingProfile {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  showDiscord: boolean;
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

export interface NetworkingDraft {
  directoryVisible: boolean;
  showSurname: boolean;
  showPhoto: boolean;
  showProject: boolean;
  showGithub: boolean;
  showDiscord: boolean;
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

export const NETWORKING_PROFILE_PATH = "/networking-profile";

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
    showDiscord: profile.showDiscord,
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
        showDiscord: draft.showDiscord,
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
