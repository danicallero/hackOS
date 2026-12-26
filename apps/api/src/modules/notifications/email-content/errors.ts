import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { BadRequestError } from "../../../runtime/errors.js";

export const contentEmpty = () =>
  new BadRequestError("The email content has no text, image or button", {
    code: ERROR_REASONS.EMAIL_CONTENT_EMPTY,
  });

export const contentTooLong = () =>
  new BadRequestError("The email content is too long", {
    code: ERROR_REASONS.EMAIL_CONTENT_TOO_LONG,
  });

export const contentTooComplex = () =>
  new BadRequestError("The email content is nested too deeply or has too many elements", {
    code: ERROR_REASONS.EMAIL_CONTENT_TOO_COMPLEX,
  });
