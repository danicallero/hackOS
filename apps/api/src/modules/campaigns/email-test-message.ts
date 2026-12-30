import {
  CAMPAIGN_EMAIL_TEST_IMAGES_MAX_MB,
  type CampaignAsset,
  type CampaignDeliveryDetail,
  type CampaignDeliveryProblem,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { translateEmail } from "../../lib/i18n.js";
import { ConflictError } from "../../runtime/errors.js";
import { escapeHtml, type RenderedEmail } from "../notifications/templates.js";
import { assertNotCanceled } from "./deliveries.js";
import { deliveryNotEmail, deliveryNotReady } from "./delivery-errors.js";
import { emailFor, emailImages } from "./email-render.js";

type Reason = CampaignDeliveryProblem["reason"];

const NOTHING_TO_SEND: readonly Reason[] = ["body_missing", "body_invalid"];
/**
 * H18, H60: whoever may read the campaign cannot download these files either. A result that is not
 * public yet is not one of them: the team prepares its email, and tries it, before the reveal.
 */
const NOT_FOR_ANYONE: readonly Reason[] = ["source_unknown", "name_not_public"];

export const testImageCid = (assetId: number) => `campaign-image-${assetId}@hackos`;

export interface TestEmail extends RenderedEmail {
  /** What `html` shows as `cid:`. They go inside the message. */
  images: CampaignAsset[];
}

function assertNone(problems: CampaignDeliveryProblem[]): void {
  if (problems.length > 0) throw deliveryNotReady(problems);
}

function assertHasLanguage({ email, problems }: CampaignDeliveryDetail, language: Language): void {
  if (!email?.[language]) assertNone([{ assetId: null, language, reason: "empty" }]);
  assertNone(
    problems.filter(
      (found) => found.language === language && NOTHING_TO_SEND.includes(found.reason),
    ),
  );
}

function assertImagesFit(images: readonly CampaignAsset[]): void {
  const bytes = images.reduce((total, { sizeBytes }) => total + sizeBytes, 0);
  if (bytes > CAMPAIGN_EMAIL_TEST_IMAGES_MAX_MB * 1024 * 1024) {
    throw new ConflictError("The images are too heavy to go inside a message", {
      code: ERROR_REASONS.CAMPAIGN_EMAIL_TEST_TOO_HEAVY,
      maxMb: CAMPAIGN_EMAIL_TEST_IMAGES_MAX_MB,
    });
  }
}

/**
 * #1420: one language of an email as `emailFor` makes it, approved or not. Its images go inside
 * the message because the public address of a draft's images does not work, and must not. The
 * problems that only matter to the audience do not stop it: seeing them is what a test is for.
 */
export function testEmail(
  delivery: CampaignDeliveryDetail,
  language: Language,
  placeUrl?: string,
): TestEmail {
  if (delivery.kind !== "email") throw deliveryNotEmail();
  assertNotCanceled(delivery);
  assertHasLanguage(delivery, language);
  const { subject, html, text } = emailFor(delivery, language, { placeUrl });
  const source = ({ url }: { url: string }) => `src="${escapeHtml(url)}"`;
  const shown = emailImages(delivery).filter((image) => html.includes(source(image)));
  const isShown = (id: number | null) => shown.some(({ assetId }) => assetId === id);
  assertNone(
    delivery.problems.filter(
      ({ assetId, reason }) => isShown(assetId) && NOT_FOR_ANYONE.includes(reason),
    ),
  );
  const images = delivery.items.map(({ asset }) => asset).filter(({ id }) => isShown(id));
  assertImagesFit(images);
  return {
    subject: translateEmail("mail.testSubject", language, { subject }).trim(),
    html: shown.reduce(
      (page, image) => page.replaceAll(source(image), `src="cid:${testImageCid(image.assetId)}"`),
      html,
    ),
    text,
    images,
  };
}
