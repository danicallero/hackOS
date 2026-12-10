import { expoClient } from "@better-auth/expo/client";
import { REQUEST_TIMEOUT_MS } from "@hackos/shared/request-timeout";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { resetCoachMarks } from "@/lib/coach-mark";
import { clearHelpListPrefs } from "@/lib/help-list-prefs";
import { clearPeopleListPrefs } from "@/lib/people-list-prefs";
import { clearScheduleListPrefs } from "@/lib/schedule-list-prefs";
import type { ApiMode } from "./api-mode";
import { clientHeaders } from "./client-build";
import { resetViewedEdition } from "./edition";
import { API_URL } from "./env";
import { notifySignOut } from "./sign-out-events";
import { isUpgradeRequired, markUpgradeRequired } from "./upgrade-required";

const STORAGE_PREFIX = "hackos";
let activeStoragePrefix = STORAGE_PREFIX;

/**
 * Better Auth client for the Expo app (H4, H55). Points at the same Better
 * Auth instance as `apps/web/src/lib/auth-client.ts`, but sessions live in
 * `expo-secure-store` instead of a browser cookie jar — the `expoClient`
 * plugin pairs with the server's `expo()` plugin
 * (apps/api/src/modules/identity/auth.ts) to stamp the app's custom scheme
 * on the Origin header and manage the deep-link auth redirect.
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
  } catch {
    // Local sign-out must never fail: SecureStore errors are swallowed so a
    // device without reachable storage still lands on the sign-in screen.
  }
}

async function clearSecureStoreSessionKey(baseKey: string): Promise<void> {
  const stored = await SecureStore.getItemAsync(baseKey);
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

/** Wipes the on-device session's SecureStore keys. */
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
  } catch {
    // Swallowed — see deleteStoredKey.
  }
}

/** Wipes the in-memory Better Auth session atom. */
function clearSessionAtom(): void {
  try {
    const sessionAtom = authClient.$store.atoms.session;
    sessionAtom.set({ ...sessionAtom.get(), data: null, error: null, isPending: false });
  } catch {
    // Swallowed — the atom is only a mirror; storage is already cleared.
  }
}

/** Wipes the on-device session (SecureStore keys + in-memory session atom). */
async function clearLocalSession(): Promise<void> {
  await clearStoredSession();
  clearSessionAtom();
}

/**
 * H4/#757: provide an immediate local escape when a sign-out attempt has
 * already failed in the UI. SecureStore cleanup continues in the background,
 * but navigation must never depend on it completing.
 */
export function forceLocalSignOut(): void {
  void clearStoredSession();
  clearSessionAtom();
  void notifySignOut();
}

/** Best-effort server-side revocation, fired after the device is signed out. */
async function revokeServerSession(sessionCookie: string): Promise<void> {
  try {
    await authClient.$fetch(`${API_URL.replace(/\/+$/, "")}/api/auth/sign-out`, {
      method: "POST",
      onRequest: ({ headers }) => headers.set("cookie", sessionCookie),
    });
  } catch {
    // Best effort — the device is already signed out locally; a failed server
    // revocation must never surface as an error to the user.
  }
}

/** Local-first sign-out for an endpoint switch; server revocation is best effort. */
export function signOutForEnvironmentChange(): void {
  let sessionCookie = "";
  try {
    sessionCookie = authClient.getCookie();
  } catch {
    // Local cleanup still lets the user switch if SecureStore is unavailable.
  }
  forceLocalSignOut();
  if (sessionCookie) void revokeServerSession(sessionCookie);
}

/**
 * Signs out locally first and immediately: clears the on-device session so a
 * user is never stuck signed-in-looking when the server is unreachable, then
 * tells the shared /api/me store to clear, then revokes the server session as
 * a fire-and-forget request that never blocks or reports an error.
 */
export async function signOut(): Promise<Awaited<ReturnType<typeof authClient.signOut>>> {
  let sessionCookie = "";
  try {
    sessionCookie = authClient.getCookie();
  } catch {
    // Swallowed — see deleteStoredKey.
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
