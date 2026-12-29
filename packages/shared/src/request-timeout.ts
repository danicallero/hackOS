/**
 * Client request deadlines (#1367): a stalled API must end in an error state,
 * never an endless spinner. Shared by web and mobile.
 */
export const REQUEST_TIMEOUT_MS = {
  /** Below the 15 s live-query fallback poll (H55). */
  read: 12_000,
  /** Above the server's admission wait plus statement timeout. */
  write: 45_000,
  /** File uploads and generated downloads on slow venue networks. */
  transfer: 300_000,
  /** Up to 500 MB, with its progress on screen and a way to cancel it. */
  bulk: 1_800_000,
} as const;

/**
 * A transport failure, not an API answer: it is a `TypeError` like any other
 * failed `fetch`, so callers treat the outcome as unknown and retryable.
 */
export class RequestTimeoutError extends TypeError {
  constructor() {
    super("The request timed out.");
    this.name = "RequestTimeoutError";
  }
}

/**
 * Runs a request under a deadline. The returned promise settles even if the
 * transport is slow to acknowledge the abort.
 */
export async function withRequestTimeout<T>(
  timeoutMs: number,
  signal: AbortSignal | null | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const aborted = () =>
    signal?.reason ?? Object.assign(new Error("Aborted"), { name: "AbortError" });
  if (signal?.aborted) throw aborted();
  const controller = new AbortController();
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let forwardAbort: (() => void) | undefined;
  const interruption = new Promise<never>((_, reject) => {
    const interrupt = (error: unknown) => {
      reject(error);
      controller.abort();
    };
    forwardAbort = () => interrupt(aborted());
    signal?.addEventListener("abort", forwardAbort, { once: true });
    deadline = setTimeout(() => interrupt(new RequestTimeoutError()), timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), interruption]);
  } finally {
    clearTimeout(deadline);
    if (forwardAbort) signal?.removeEventListener("abort", forwardAbort);
  }
}
