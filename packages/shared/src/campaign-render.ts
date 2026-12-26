import { z } from "zod";
import { LANGS } from "./locale.js";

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
 * screens keep the 5 % title-safe margin of broadcast displays. A link preview keeps 48 px:
 * apps round its corners, X trims it to 2:1 (13.5 px off the top and the bottom), and a feed
 * shows it about 500 px wide, where 48 px are 20.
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
  "link-preview": { width: 1200, height: 627, safe: even(48) },
} as const satisfies Record<string, CampaignFormat>;

export type CampaignFormatId = keyof typeof CAMPAIGN_FORMATS;

export const CAMPAIGN_FORMAT_IDS = Object.keys(CAMPAIGN_FORMATS) as [
  CampaignFormatId,
  ...CampaignFormatId[],
];

export const CAMPAIGN_RENDER_OUTPUTS = ["png", "mp4"] as const;

export type CampaignRenderOutput = (typeof CAMPAIGN_RENDER_OUTPUTS)[number];

/**
 * The format as a file: an MP4 only takes even sides, so an odd one (the link preview's
 * 627) gains a pixel that the template draws, instead of the black row the encoder adds.
 */
export function campaignOutputFormat(
  format: CampaignFormat,
  output: CampaignRenderOutput,
): CampaignFormat {
  if (output === "png") return format;
  const evenSide = (side: number) => side + (side % 2);
  return { ...format, width: evenSide(format.width), height: evenSide(format.height) };
}

export const CAMPAIGN_FIELD_MAX_LENGTH = 500;

export const campaignRenderRequestSchema = z.object({
  template: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  format: z.enum(CAMPAIGN_FORMAT_IDS),
  locale: z.enum(LANGS),
  output: z.enum(CAMPAIGN_RENDER_OUTPUTS),
  fields: z
    .record(z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/), z.string().max(CAMPAIGN_FIELD_MAX_LENGTH))
    .default({}),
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
