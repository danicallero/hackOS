import { EDITION_CLOSED_CODE } from "@hackos/shared/editions";
import {
  errorDetailsReason,
  errorDetailsValues,
  errorReasonCopyKey,
} from "@hackos/shared/error-reasons";
import { SCAN_REPLAY_EXPIRED, SCANNER_REPLAY_MAX_AGE_DAYS } from "@hackos/shared/idempotency";
import commonEn from "@hackos/shared/locales/en/common.json";
import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { ApiError } from "./api";
import type { MessageKey } from "./i18n";

type Translate = (key: MessageKey, vars?: Record<string, string>) => string;

/** Branch on this, never on `message` (#996). */
export function apiErrorReason(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  return errorDetailsReason(err.details) ?? err.code ?? null;
}

/** Never returns `ApiError.message`: it is English server copy (#1013). */
export function apiErrorCopy(err: unknown, t: Translate): string | null {
  if (err instanceof RequestTimeoutError) return t("apiError_client_read_timeout");
  if (!(err instanceof ApiError)) return null;
  const reason = apiErrorReason(err);
  if (reason === EDITION_CLOSED_CODE) return t("editionClosedError");
  if (reason) {
    const key = errorReasonCopyKey(reason);
    if (key in commonEn) return t(key as MessageKey, errorDetailsValues(err.details));
  }
  if (err.status === 401) return t("apiErrorSessionExpired");
  if (err.status === 403) return t("apiErrorForbidden");
  if (err.status === 429) return t("apiErrorRateLimited");
  if (err.status >= 500) return t("apiErrorServer");
  return null;
}

export function apiErrorText(err: unknown, t: Translate, fallback: string): string {
  return apiErrorCopy(err, t) ?? fallback;
}

/** Client-authored `Error`s are already localized; API errors are not. */
export function errorText(err: unknown, t: Translate, fallback: string): string {
  if (err instanceof ApiError || err instanceof RequestTimeoutError) {
    return apiErrorText(err, t, fallback);
  }
  return err instanceof Error ? err.message : fallback;
}

/** Persisted in the local queue instead of the English message. */
export function scanFailureCode(err: unknown): string {
  if (!(err instanceof ApiError)) return "network";
  const reason = apiErrorReason(err);
  return reason && errorReasonCopyKey(reason) in commonEn ? reason : `http_${err.status}`;
}

/** Legacy rows hold English text. */
export function scanFailureText(code: string, t: Translate): string {
  if (code === SCAN_REPLAY_EXPIRED) {
    return t("scanReplayExpired", { days: String(SCANNER_REPLAY_MAX_AGE_DAYS) });
  }
  const key = errorReasonCopyKey(code);
  if (key in commonEn) return t(key as MessageKey);
  if (code === "http_401") return t("apiErrorSessionExpired");
  if (code === "http_403") return t("apiErrorForbidden");
  if (code === "http_429") return t("apiErrorRateLimited");
  if (/^http_5/.test(code)) return t("apiErrorServer");
  return t("requestError");
}
