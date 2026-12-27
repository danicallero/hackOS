import { LANGS } from "@hackos/shared/locale";
import { z } from "zod";

/**
 * #1420: the engine-independent render contract. A template, a format, a language and its
 * text fields go in; a PNG or an MP4 comes out. Nothing here names the engine, so the API,
 * the web lab and the command line can share it while HyperFrames stays an adapter.
 */

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CampaignFormat {
  width: number;
  height: number;
  /** Pixels kept clear of platform chrome (story header and reply bar, TV overscan). */
  safe: SafeInsets;
}

const even = (inset: number): SafeInsets => ({
  top: inset,
  right: inset,
  bottom: inset,
  left: inset,
});

/**
 * Story and reel insets follow the area Instagram covers with its header and reply bar;
 * screens keep the 5 % title-safe margin of broadcast displays.
 */
export const CAMPAIGN_FORMATS = {
  "instagram-post": { width: 1080, height: 1350, safe: even(80) },
  square: { width: 1080, height: 1080, safe: even(80) },
  story: { width: 1080, height: 1920, safe: { top: 250, right: 80, bottom: 340, left: 80 } },
  "x-landscape": { width: 1600, height: 900, safe: { top: 60, right: 80, bottom: 60, left: 80 } },
  screen: { width: 1920, height: 1080, safe: { top: 54, right: 96, bottom: 54, left: 96 } },
  "screen-vertical": {
    width: 1080,
    height: 1920,
    safe: { top: 96, right: 54, bottom: 96, left: 54 },
  },
} as const satisfies Record<string, CampaignFormat>;

export type CampaignFormatId = keyof typeof CAMPAIGN_FORMATS;

export const CAMPAIGN_FORMAT_IDS = Object.keys(CAMPAIGN_FORMATS) as [
  CampaignFormatId,
  ...CampaignFormatId[],
];

export const CAMPAIGN_RENDER_OUTPUTS = ["png", "mp4"] as const;

export type CampaignRenderOutput = (typeof CAMPAIGN_RENDER_OUTPUTS)[number];

/**
 * What a piece can tell the public before its time: a result (H60) or who is in a team
 * (H18, each member chooses whether their name shows).
 */
export const CAMPAIGN_PUBLIC_FACTS = ["winners", "member-names"] as const;

export type CampaignPublicFact = (typeof CAMPAIGN_PUBLIC_FACTS)[number];

export const CAMPAIGN_FIELD_MAX_LENGTH = 500;

export const campaignRenderRequestSchema = z.object({
  template: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  format: z.enum(CAMPAIGN_FORMAT_IDS),
  locale: z.enum(LANGS),
  output: z.enum(CAMPAIGN_RENDER_OUTPUTS),
  fields: z
    .record(z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/), z.string().max(CAMPAIGN_FIELD_MAX_LENGTH))
    .default({}),
  /**
   * The caller's statement that these facts are already public. The renderer cannot check
   * it: whoever has the database does, before asking for the render.
   */
  confirmedPublic: z.array(z.enum(CAMPAIGN_PUBLIC_FACTS)).optional(),
});

export type CampaignRenderRequest = z.infer<typeof campaignRenderRequestSchema>;

/**
 * Everything needed to reproduce a result: the request, template and engine versions, and
 * the hash of every brand file the composition used.
 */
export interface CampaignRenderResult {
  request: CampaignRenderRequest;
  template: { id: string; version: number };
  brand: string;
  assets: { source: string; sha256: string }[];
  engine: { name: string; version: string };
  width: number;
  height: number;
  /** Null for a still. */
  durationSeconds: number | null;
  bytes: number;
  sha256: string;
  path: string;
}
