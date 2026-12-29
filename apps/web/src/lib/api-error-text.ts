import {
  apiErrorCopyKey,
  errorDetailsValues,
  errorReasonCopyKey,
} from "@hackos/shared/error-reasons";
import commonEn from "@hackos/shared/locales/en/common.json";
import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import type { Translate } from "@/lib/i18n";

/** Never returns `ApiError.message`, which is English server copy (#1013). */
export function apiErrorCopy(err: unknown, t: Translate): string | null {
  if (err instanceof RequestTimeoutError) return t("apiError_client_read_timeout");
  if (!(err instanceof ApiError)) return null;
  const key = apiErrorCopyKey(err.status, apiErrorReason(err), commonEn);
  return key && t(key, errorDetailsValues(err.details));
}

/** For a reason that a record keeps, instead of an error that a request answered. */
export function apiReasonText(
  reason: string | null,
  t: Translate,
  details?: unknown,
): string | null {
  const key = reason && errorReasonCopyKey(reason);
  return key && key in commonEn
    ? t(key as keyof typeof commonEn, errorDetailsValues(details))
    : null;
}

export function apiErrorText(err: unknown, t: Translate, fallback: string): string {
  return apiErrorCopy(err, t) ?? fallback;
}

/** Client-authored `Error` messages are already localized and pass through. */
export function errorText(err: unknown, t: Translate, fallback: string): string {
  if (err instanceof ApiError || err instanceof RequestTimeoutError) {
    return apiErrorText(err, t, fallback);
  }
  return err instanceof Error ? err.message : fallback;
}

/** Only a transient failure is worth a Retry (R038). */
export function canRetry(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
}

/** A localized string cannot say whether retrying helps, so it is not a failure to retry (R038). */
type NotText<E> = unknown extends E
  ? unknown
  : [Extract<E, string>] extends [never]
    ? unknown
    : never;

/** A Retry comes with the caught error, and the component hides it when it cannot help (R038). */
export type RetryProps<E> =
  | { onRetry?: undefined; error?: unknown }
  | { onRetry: (() => void) | undefined; error: E & NotText<E> };
