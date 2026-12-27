import type { CampaignDeliveryDetail, CampaignDeliveryProblem } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { BadRequestError, ConflictError } from "../../runtime/errors.js";

export const deliveryNotReady = (problems: readonly CampaignDeliveryProblem[]) =>
  new ConflictError("The delivery cannot go out as it is", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_READY,
    problems,
  });

export const deliveryNotEmail = () =>
  new BadRequestError("Only an email delivery has a subject, a body and an audience", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_EMAIL,
  });

export const deliveryAlreadySent = () =>
  new ConflictError("The send of this delivery already started", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_SENT,
  });

export const deliveryScheduled = () =>
  new ConflictError("The delivery is scheduled", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_SCHEDULED,
  });

/** What went out, or is about to, stays as it was approved. */
export function assertNotGoingOut({
  send,
  scheduledSend,
  publication,
}: Pick<CampaignDeliveryDetail, "send" | "scheduledSend" | "publication">): void {
  if (send) throw deliveryAlreadySent();
  if (scheduledSend?.status === "scheduled") throw deliveryScheduled();
  // Only an attempt that certainly did not publish leaves the delivery free for something else.
  if (!publication || publication.status === "failed" || publication.status === "canceled") return;
  throw publication.status === "scheduled" ? deliveryScheduled() : deliveryAlreadySent();
}
