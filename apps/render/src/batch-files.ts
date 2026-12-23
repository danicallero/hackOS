import { join, resolve } from "node:path";
import {
  CAMPAIGN_FORMAT_IDS,
  type CampaignBatchPiece,
  type CampaignRenderRequest,
  campaignBatchRequestSchema,
} from "@hackos/shared/campaign-render";
import {
  type PreparedRender,
  prepareRender,
  type RenderOptions,
  RenderRequestError,
} from "./render.js";

export interface BatchFilesOptions extends Omit<RenderOptions, "images" | "outPath"> {
  outDir: string;
  /** Where the relative image paths of the request start from. */
  imagesFrom: string;
}

export interface BatchFile {
  file: string;
  render: PreparedRender;
}

/**
 * Every file a batch asks for, checked and composed. All the problems come out together, so
 * a long request is not corrected one run at a time.
 */
export async function prepareBatch(
  input: unknown,
  options: BatchFilesOptions,
): Promise<BatchFile[]> {
  const parsed = campaignBatchRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw invalid(
      parsed.error.issues.map(({ path, message }) => `${path.join(".") || "request"}: ${message}`),
    );
  }
  const files: BatchFile[] = [];
  const names = new Set<string>();
  // A mistake in a piece shows up in each of its files; it is reported once.
  const problems = new Set<string>();
  for (const [index, piece] of parsed.data.pieces.entries()) {
    for (const request of requestsOf(piece)) {
      const file = fileName(piece, request);
      if (names.has(file)) {
        problems.add(`${file} would be written twice: give the pieces different names`);
      }
      names.add(file);
      try {
        files.push({ file, render: await prepareFile(piece, request, file, options) });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        problems.add(`Piece ${index + 1} (${piece.name ?? piece.template}): ${message}`);
      }
    }
  }
  if (problems.size > 0) throw invalid([...problems]);
  return files;
}

function invalid(problems: string[]): RenderRequestError {
  return new RenderRequestError(["The batch is not valid:", ...problems].join("\n- "));
}

function requestsOf(piece: CampaignBatchPiece): CampaignRenderRequest[] {
  const { name: _name, formats, outputs, images: _images, ...shared } = piece;
  const formatIds = formats === "all" ? CAMPAIGN_FORMAT_IDS : formats;
  return formatIds.flatMap((format) => outputs.map((output) => ({ ...shared, format, output })));
}

/** Every part comes from the schema: lower case letters, digits and dashes. */
function fileName(piece: CampaignBatchPiece, { locale, format, output }: CampaignRenderRequest) {
  return `${piece.name ?? piece.template}-${locale}-${format}.${output}`;
}

function prepareFile(
  piece: CampaignBatchPiece,
  request: CampaignRenderRequest,
  file: string,
  { outDir, imagesFrom, ...options }: BatchFilesOptions,
): Promise<PreparedRender> {
  const images = Object.fromEntries(
    Object.entries(piece.images).map(([name, path]) => [name, resolve(imagesFrom, path)]),
  );
  return prepareRender(request, { ...options, images, outPath: join(outDir, file) });
}
