import { BRAND_FILE_MAX_MB, BRAND_PLACES, brandPlace } from "@hackos/shared/brand";
import { type BrandColors, brandColorsSchema } from "@hackos/shared/brand-colors";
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
 * What a piece can tell the public before its time: a result (H60) or who is in a team
 * (H18, each member chooses whether their name shows).
 */
export const CAMPAIGN_PUBLIC_FACTS = ["winners", "member-names"] as const;

export type CampaignPublicFact = (typeof CAMPAIGN_PUBLIC_FACTS)[number];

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
  /**
   * The caller's statement that these facts are already public. The renderer cannot check
   * it: whoever has the database does, before asking for the render.
   */
  confirmedPublic: z.array(z.enum(CAMPAIGN_PUBLIC_FACTS)).optional(),
  /**
   * The caller's statement that this is not public yet and that it keeps the file to itself
   * until then. A name is never drawn that way: only its owner decides whether it shows (H18).
   */
  notPublicYet: z.array(z.literal("winners")).optional(),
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
  /** The ones the edition had chosen; the rest are the template's. */
  colors: BrandColors;
  /** The SHA-256 of each font the edition had, by its slot. */
  fonts: Record<string, string>;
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

/** The cap of every image hackOS stores. */
export const CAMPAIGN_RENDER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const CAMPAIGN_RENDER_MAX_IMAGES = 12;
/** A 5 MB file can declare a drawing that takes gigabytes once Chrome opens it. */
export const CAMPAIGN_RENDER_IMAGE_MAX_PIXELS = 50_000_000;

const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4;

/** Cleaning an SVG writes it again, which can make it a little longer than what was uploaded. */
const BRAND_FILE_MAX_BYTES = 2 * BRAND_FILE_MAX_MB * 1024 * 1024;

/** What the render worker takes (docs/features/campaign-render.md § Render worker). */
export const campaignRenderJobSchema = z.strictObject({
  request: campaignRenderRequestSchema,
  /** The bytes of each image in base64, by the name the template gives it. */
  images: z
    .record(
      z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/),
      z.string().max(base64Length(CAMPAIGN_RENDER_IMAGE_MAX_BYTES), {
        error: `Up to ${CAMPAIGN_RENDER_IMAGE_MAX_BYTES / 1024 / 1024} MB for each image`,
      }),
    )
    .refine((images) => Object.keys(images).length <= CAMPAIGN_RENDER_MAX_IMAGES, {
      error: `Up to ${CAMPAIGN_RENDER_MAX_IMAGES} images`,
    })
    .default({}),
  /** The edition's own files in base64, by their slot: its fonts and the drawings of the piece. */
  brand: z
    .record(
      z.string().refine((slot) => brandPlace(slot) !== null, { error: "Unknown slot" }),
      z.string().max(base64Length(BRAND_FILE_MAX_BYTES)),
    )
    .default({}),
  colors: brandColorsSchema.default({}),
});

export type CampaignRenderJob = z.infer<typeof campaignRenderJobSchema>;

/** Every slot at the size an upload can have, which only the brand sheet comes near. */
const BRAND_MAX_BYTES = BRAND_PLACES.length * base64Length(BRAND_FILE_MAX_MB * 1024 * 1024);

/** The largest body the worker reads, with room for its text. */
export const CAMPAIGN_RENDER_JOB_MAX_BYTES =
  CAMPAIGN_RENDER_MAX_IMAGES * base64Length(CAMPAIGN_RENDER_IMAGE_MAX_BYTES) +
  BRAND_MAX_BYTES +
  1024 * 1024;

/**
 * The lines the worker answers an accepted job with. `progress` repeats while nothing
 * changes, so silence means the worker is gone; the other two are the last line, and the
 * `result.bytes` bytes of the file come right after `rendered`.
 */
export type CampaignRenderEvent =
  | { type: "progress"; percent: number }
  | { type: "rendered"; result: Omit<CampaignRenderResult, "path"> }
  | { type: "failed"; code: "failed" | "timeout" | "stopping"; message: string };

/**
 * A piece as a page that needs no other file, to look at while it is written. It runs no script:
 * whoever shows it holds its animations at `stillAtSeconds`, the moment of the image.
 */
export interface CampaignPiecePreview {
  html: string;
  stillAtSeconds: number;
}

/** The JSON of any other answer. A 503 clears by itself and says when to try in `Retry-After`. */
export interface CampaignRenderRefusal {
  code:
    | "unauthorized"
    | "bad_request"
    | "too_large"
    /** The template cannot draw this request; the same one will never work. */
    | "invalid_request"
    | "failed"
    | "busy"
    | "not_ready"
    | "stopping";
  message: string;
  /** Names of what an `invalid_request` is about. */
  parts?: Partial<
    Record<"fields" | "images" | "brand" | "confirmedPublic" | "notPublicYet", readonly string[]>
  >;
}

/**
 * One piece of a batch: a render request for several formats and outputs at once. It takes
 * the rest of the request as it is, so what the request learns to carry works here too.
 */
export const campaignBatchPieceSchema = campaignRenderRequestSchema
  .omit({ format: true, output: true })
  .extend({
    /** Starts the file names; the template's id when left out. */
    name: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,63}$/)
      .optional(),
    formats: z.union([z.literal("all"), z.array(z.enum(CAMPAIGN_FORMAT_IDS)).min(1)], {
      error: `Use "all" or a list of ${CAMPAIGN_FORMAT_IDS.join(", ")}`,
    }),
    outputs: z.array(z.enum(CAMPAIGN_RENDER_OUTPUTS)).min(1),
    /** Where each image is, by the name the template gives it. */
    images: z.record(z.string(), z.string().min(1)).default({}),
  })
  .strict();

export type CampaignBatchPiece = z.infer<typeof campaignBatchPieceSchema>;

export const CAMPAIGN_BATCH_MAX_PIECES = 50;

export const campaignBatchRequestSchema = z.strictObject({
  pieces: z.array(campaignBatchPieceSchema).min(1).max(CAMPAIGN_BATCH_MAX_PIECES),
});

export type CampaignBatchFile = { file: string } & (
  | {
      status: "rendered";
      attempts: number;
      seconds: number;
      result: Omit<CampaignRenderResult, "path">;
    }
  | {
      status: "failed";
      attempts: number;
      seconds: number;
      request: CampaignRenderRequest;
      template: CampaignRenderResult["template"];
      error: string;
    }
  | {
      status: "canceled";
      request: CampaignRenderRequest;
      template: CampaignRenderResult["template"];
      /** Only when something the render started could not be stopped. */
      error?: string;
    }
);

/** What a batch produced, one entry per file it was asked for, in the order of the request. */
export interface CampaignBatchManifest {
  status: "completed" | "failed" | "canceled";
  startedAt: string;
  finishedAt: string;
  brand: string;
  engine: CampaignRenderResult["engine"];
  totals: { files: number; rendered: number; failed: number; canceled: number };
  files: CampaignBatchFile[];
}
