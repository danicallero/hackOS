import type { CampaignDeliveryProblem } from "@hackos/shared/campaigns";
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
