import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { ServiceUnavailableError } from "../../../runtime/errors.js";

const PROVIDER_TIMEOUT_MS = 15_000;

/** The cause is logged without the URL, which carries the key, or the provider's body. */
export function providerFailure(label: string, cause: string): ServiceUnavailableError {
  console.error(`[translations] ${label} failed: ${cause}`);
  return new ServiceUnavailableError("The translation provider failed", {
    code: ERROR_REASONS.TRANSLATION_FAILED,
  });
}

export async function providerRequest<T>(label: string, url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (response.ok) return (await response.json()) as T;
  } catch (error) {
    throw providerFailure(label, error instanceof Error ? error.name : "network error");
  }
  await response.body?.cancel();
  throw providerFailure(label, `HTTP ${response.status}`);
}
