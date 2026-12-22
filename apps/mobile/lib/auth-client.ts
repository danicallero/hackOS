import { expoClient } from "@better-auth/expo/client";
import { REQUEST_TIMEOUT_MS } from "@hackos/shared/request-timeout";
import { withoutTrailingSlashes } from "@hackos/shared/url";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { resetCoachMarks } from "@/lib/coach-mark";
import { clearHelpListPrefs } from "@/lib/help-list-prefs";
import { clearPeopleListPrefs } from "@/lib/people-list-prefs";
import { clearScheduleListPrefs } from "@/lib/schedule-list-prefs";
import type { ApiMode } from "./api-mode-types";
import { clientHeaders } from "./client-build";
import { resetViewedEdition } from "./edition";
import { API_URL } from "./env";
import { notifySignOut } from "./sign-out-events";
import { isUpgradeRequired, markUpgradeRequired } from "./upgrade-required";

const STORAGE_PREFIX = "hackos";
let activeStoragePrefix = STORAGE_PREFIX;

/**
 * H4, H55. `expoClient` keeps the session in SecureStore and pairs with the server's `expo()`
 * plugin (apps/api/src/modules/identity/auth.ts).
 */
function createMobileAuthClient(mode: ApiMode = "production") {
  activeStoragePrefix = mode === "development" ? "hackos-dev" : STORAGE_PREFIX;
  return createAuthClient({
    baseURL: API_URL,
    fetchOptions: {
      headers: clientHeaders(),
      // Sign-in must not spin forever against a stalled API (#1367).
      timeout: REQUEST_TIMEOUT_MS.write,
      // Sign-in and session calls hit the same floor as application reads (#999).
      onError: ({ error }) => {
        if (isUpgradeRequired(error.status, (error as { code?: string }).code)) {
          markUpgradeRequired();
        }
      },
    },
    plugins: [
      expoClient({
        scheme: "hackos",
        // Production retains the original key for existing installs. A dev
        // session must never be sent to the production origin (or vice versa).
        storagePrefix: activeStoragePrefix,
        storage: SecureStore,
      }),
      inferAdditionalFields({
        user: {
          surname: { type: "string", required: true },
          language: { type: "string", required: false },
        },
      }),
    ],
  });
}

export let authClient = createMobileAuthClient();

/** Rebuild Better Auth because its base URL and SecureStore namespace are immutable. */
export function configureAuthClient(mode: ApiMode): void {
  authClient = createMobileAuthClient(mode);
}

// Keep this export stable for forms while resolving the active client at the
// moment the user submits, after an endpoint switch has rebuilt it.
export const signIn = {
  email: (...args: Parameters<typeof authClient.signIn.email>) => {
    // A new session always starts on the current edition.
    resetViewedEdition();
    return authClient.signIn.email(...args);
  },
};

const sessionCookieKey = () => `${activeStoragePrefix}_cookie`;
const sessionDataKey = () => `${activeStoragePrefix}_session_data`;
// The expo plugin mirrors the browser cookie jar and session JSON in
// expo-secure-store, chunking larger payloads as "key.0..N" with the base key
// holding "\u0001ba-chunks:<count>". Sign-out must drop the chunked keys too,
// or token material lingers on the device.
const CHUNK_MARKER = "\u0001ba-chunks:";

async function deleteStoredKey(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch (error) {
    // Local sign-out must never fail on unreachable storage.
    console.warn("Could not delete a session key", error);
  }
}

async function clearSecureStoreSessionKey(baseKey: string): Promise<void> {
  let stored: string | null = null;
  try {
    stored = await SecureStore.getItemAsync(baseKey);
  } catch (error) {
    console.warn("Could not read a session key", error);
  }
  if (stored?.startsWith(CHUNK_MARKER)) {
    const count = Number(stored.slice(CHUNK_MARKER.length));
    if (Number.isInteger(count) && count > 0) {
      await Promise.all(
        Array.from({ length: count }, (_, index) => deleteStoredKey(`${baseKey}.${index}`)),
      );
    }
  }
  await deleteStoredKey(baseKey);
}

async function clearStoredSession(): Promise<void> {
  try {
    await Promise.all([
      clearSecureStoreSessionKey(sessionCookieKey()),
      clearSecureStoreSessionKey(sessionDataKey()),
      resetCoachMarks(),
      clearHelpListPrefs(),
      clearPeopleListPrefs(),
      clearScheduleListPrefs(),
    ]);
  } catch (error) {
    console.warn("Could not clear the stored session", error);
  }
}

function clearSessionAtom(): void {
  try {
    const sessionAtom = authClient.$store.atoms.session;
    sessionAtom.set({ ...sessionAtom.get(), data: null, error: null, isPending: false });
  } catch (error) {
    console.warn("Could not clear the session atom", error);
  }
}

async function clearLocalSession(): Promise<void> {
  await clearStoredSession();
  clearSessionAtom();
}

/** H4/#757: navigation must never wait for SecureStore cleanup. */
export function forceLocalSignOut(): void {
  void clearStoredSession();
  clearSessionAtom();
  void notifySignOut();
}

async function revokeServerSession(sessionCookie: string): Promise<void> {
  try {
    await authClient.$fetch(`${withoutTrailingSlashes(API_URL)}/api/auth/sign-out`, {
      method: "POST",
      onRequest: ({ headers }) => headers.set("cookie", sessionCookie),
    });
  } catch (error) {
    console.warn("Server session revocation failed", error);
  }
}

export function signOutForEnvironmentChange(): void {
  let sessionCookie = "";
  try {
    sessionCookie = authClient.getCookie();
  } catch (error) {
    console.warn("Could not read the session cookie", error);
  }
  forceLocalSignOut();
  if (sessionCookie) void revokeServerSession(sessionCookie);
}

/** Local-first: an unreachable server must never leave the user looking signed in. */
export async function signOut(): Promise<Awaited<ReturnType<typeof authClient.signOut>>> {
  let sessionCookie = "";
  try {
    sessionCookie = authClient.getCookie();
  } catch (error) {
    console.warn("Could not read the session cookie", error);
  }
  await clearLocalSession();
  // Listener cleanup that still needs this session (#966: switching off the
  // device's Live Activity delivery) goes out before the revocation, which
  // would otherwise reject it as unauthenticated.
  const cleanup = notifySignOut();
  if (sessionCookie) {
    const revoke = () => revokeServerSession(sessionCookie);
    void cleanup.then(revoke, revoke);
  }
  return { data: { success: true }, error: null };
}
