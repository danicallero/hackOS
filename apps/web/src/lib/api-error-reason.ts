import { errorDetailsReason } from "@hackos/shared/error-reasons";
import { ApiError } from "@/lib/api";

/**
 * AppError subclasses answer with a generic `code` and put the domain reason in
 * `details.code`.
 */
export function apiErrorReason(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  return errorDetailsReason(err.details) ?? err.code;
}
