"use client";

// H15: the token is POSTed only after a button press.

import { useCallback, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

type TokenActionState = "ready" | "loading" | "done" | "error" | "expired" | "used";

interface UseTokenActionOptions {
  token: string | null;
  endpoint: string;
  isExpired: (err: unknown) => boolean;
  invalidLinkMessage: string;
  fallbackMessage: string;
}

interface UseTokenActionResult<T> {
  state: TokenActionState;
  result: T | null;
  errorMsg: string;
  linkInvalid: boolean;
  error: unknown;
  retry: () => Promise<void>;
}

/** Retries reuse the idempotency key. */
export function useTokenAction<T>({
  token,
  endpoint,
  isExpired,
  invalidLinkMessage,
  fallbackMessage,
}: UseTokenActionOptions): UseTokenActionResult<T> {
  const { t } = useLocale();
  const [state, setState] = useState<TokenActionState>("ready");
  const [result, setResult] = useState<T | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const idempotencyKey = useRef<string | null>(null);

  const run = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    setLinkInvalid(false);
    setError(null);
    if (!token) {
      setLinkInvalid(true);
      setErrorMsg(invalidLinkMessage);
      setState("error");
      return;
    }
    idempotencyKey.current ??= crypto.randomUUID();
    try {
      const res = await api.post<T>(
        endpoint,
        { token },
        { headers: { "Idempotency-Key": idempotencyKey.current } },
      );
      setResult(res);
      setState("done");
    } catch (err) {
      if (isExpired(err)) {
        setState("expired");
        return;
      }
      if (
        err instanceof ApiError &&
        (err.details as { code?: string } | undefined)?.code === "confirmation_used"
      ) {
        setState("used");
        return;
      }
      if (err instanceof ApiError && err.code === "not_found") {
        setLinkInvalid(true);
        setErrorMsg(invalidLinkMessage);
      } else {
        setError(err);
        setErrorMsg(apiErrorText(err, t, fallbackMessage));
      }
      setState("error");
    }
  }, [token, endpoint, isExpired, invalidLinkMessage, fallbackMessage, t]);

  return { state, result, errorMsg, linkInvalid, error, retry: run };
}

/** H15: the confirm endpoint signals an expired window in two shapes. */
export function isConfirmExpiredError(err: unknown): boolean {
  if (!(err instanceof ApiError) || !err.details || typeof err.details !== "object") return false;
  const details = err.details as { code?: unknown; expired?: unknown };
  return details.code === "confirmation_expired" || details.expired === true;
}

export function isDeclineExpiredError(err: unknown): boolean {
  if (!(err instanceof ApiError) || !err.details || typeof err.details !== "object") return false;
  const details = err.details as { code?: unknown; status?: unknown };
  return details.code === "confirmation_expired" || details.status === "expired";
}
