import {
  EMAIL_CONTENT_LENGTH,
  type EmailContent,
  type EmailContentFormat,
} from "@hackos/shared/email-content";
import { type EmailBlock, emailDocumentSchema } from "@hackos/shared/email-document";
import { convertHtml, type ImageAddress } from "./converter.js";
import { contentEmpty, contentTooLong } from "./errors.js";
import { parseHtml } from "./html.js";
import { markdownToHtml } from "./markdown.js";

/**
 * H52, #1420: turns what an organizer wrote into the document `renderRichEmail` takes, with a
 * warning for everything the email does not keep. Throws `BadRequestError` when nothing is left to
 * send or a limit is passed; the content is never cut. `imageAddress` gives the address of an image
 * from what the source calls it, or null to leave the image out.
 */
export function parseEmailContent(
  source: string,
  format: EmailContentFormat,
  imageAddress: ImageAddress = (written) => written,
): EmailContent {
  if (source.length > EMAIL_CONTENT_LENGTH[format]) throw contentTooLong();
  const html = format === "markdown" ? markdownToHtml(source) : source;
  const { blocks, warnings } = convertHtml(parseHtml(html), format, imageAddress);
  if (blocks.length === 0) throw contentEmpty();
  return { document: withinLimits(blocks), warnings };
}

function withinLimits(blocks: EmailBlock[]): EmailContent["document"] {
  const checked = emailDocumentSchema.safeParse({ blocks });
  if (checked.success) return checked.data;
  // The converter writes valid fields, so only a size can fail; anything else is a bug to surface.
  const isSize = checked.error.issues.every(
    ({ code, path }) => code === "too_big" || path.length === 0,
  );
  throw isSize ? contentTooLong() : checked.error;
}
