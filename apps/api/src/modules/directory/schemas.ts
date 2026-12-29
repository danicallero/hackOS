import { isAccountLink, socialUrlOf } from "@hackos/shared/social-links";
import { z } from "zod";

const CONTROL_CHARACTERS = /\p{Cc}/u;
function publicText(max: number) {
  return z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length <= max, { message: `Must be at most ${max} characters` })
    .refine((value) => !CONTROL_CHARACTERS.test(value), {
      message: "Must not contain control characters",
    })
    .transform((value) => (value === "" ? null : value))
    .nullable();
}

export const bioText = z
  .string()
  .transform((value) => value.replace(/\r\n?/g, "\n").trim())
  .refine((value) => value.length <= 500, { message: "Must be at most 500 characters" })
  .refine((value) => !/[^\P{Cc}\n]/u.test(value), {
    message: "Must not contain control characters",
  })
  .transform((value) => (value === "" ? null : value))
  .nullable();

export const SOCIAL_KINDS = [
  "linkedin",
  "github",
  "discord",
  "x",
  "instagram",
  "website",
  "other",
] as const;
export const SOCIALS_MAX = 6;

const socialUrl = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .transform((value, ctx) => {
    const url = socialUrlOf(value);
    if (url === null) {
      ctx.addIssue({ code: "custom", message: "Must be a valid https link" });
      return z.NEVER;
    }
    return url;
  });

export const socialLink = z.object({ kind: z.enum(SOCIAL_KINDS), url: socialUrl });
export type SocialLink = z.infer<typeof socialLink> & {
  /** What a reader sees when the address says nothing, as Discord's. */
  name?: string;
};

// Linked accounts come only from signing in to them, so they cannot be typed in.
const socials = z
  .array(socialLink)
  .max(SOCIALS_MAX)
  .refine((links) => new Set(links.map((link) => link.url)).size === links.length, {
    message: "Each link may appear only once",
  })
  .transform((links) => links.filter((link) => !isAccountLink(link.kind)));

export const publicProfileBody = z.object({
  directoryVisible: z.boolean(),
  showSurname: z.boolean(),
  showPhoto: z.boolean(),
  showProject: z.boolean(),
  // #935: older clients omit it; the stored setting is kept (new profiles default to visible).
  showGithub: z.boolean().optional(),
  // #935: also kept when omitted, but new profiles default to hidden.
  showDiscord: z.boolean().optional(),
  headline: publicText(80),
  locationNote: publicText(60),
  // #935: omitted keeps the stored value, so older clients replace only what they know.
  bio: bioText.optional(),
  socials: socials.optional(),
  shareCv: z.boolean().optional(),
});
export const ownPublicProfileBody = publicProfileBody.extend({
  completeOnboarding: z.boolean().optional(),
});

export type PublicProfileInput = z.infer<typeof publicProfileBody>;

export const userParams = z.object({ userId: z.coerce.number().int().positive() });
export const moderationParams = z.object({ id: z.coerce.number().int().positive() });
export const moderationBody = z.object({ reason: z.string().trim().min(1).max(500) });

// `expertiseIds` sent by older clients is ignored: the areas are the help desk topics.
export const mentorProfileBody = z.object({ published: z.boolean() });
