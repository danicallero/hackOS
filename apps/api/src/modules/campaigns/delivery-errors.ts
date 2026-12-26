import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { ConflictError } from "../../runtime/errors.js";

export const deliveryAlreadySent = () =>
  new ConflictError("The send of this delivery already started", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_SENT,
  });

export const deliveryScheduled = () =>
  new ConflictError("The delivery is scheduled", {
    code: ERROR_REASONS.CAMPAIGN_DELIVERY_SCHEDULED,
  });

/** Only an attempt that certainly did not publish leaves the delivery free for something else. */
export function assertNotGoingOut({
  publication,
}: Pick<CampaignDeliveryDetail, "publication">): void {
  if (!publication || publication.status === "failed" || publication.status === "canceled") return;
  throw publication.status === "scheduled" ? deliveryScheduled() : deliveryAlreadySent();
}
