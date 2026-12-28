import { REQUEST_TIMEOUT_MS } from "@hackos/shared/request-timeout";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { API_URL } from "./env";
import { resetOnboardingOffered } from "./onboarding";
import { notifySignOut } from "./sign-out-events";

/** Cookies need `credentials: "include"` because web and API are different origins. */
export const authClient = createAuthClient({
  baseURL: API_URL,
  // A stalled API must not leave sign-in spinning (#1367).
  fetchOptions: { credentials: "include", timeout: REQUEST_TIMEOUT_MS.write },
  plugins: [
    inferAdditionalFields({
      user: {
        surname: { type: "string", required: true },
        language: { type: "string", required: false },
        // H51: read when the account is created; it is not a column of the user.
        promotionalMail: { type: "boolean", required: false },
      },
    }),
  ],
});

export const { signIn, signUp } = authClient;

/**
 * Ends the identity boundary at once: a profile request started under the old
 * cookie could otherwise finish later and restore the previous account.
 */
export async function signOut(...args: Parameters<typeof authClient.signOut>) {
  const result = await authClient.signOut(...args);
  if (!result.error) {
    resetOnboardingOffered();
    notifySignOut();
  }
  return result;
}
