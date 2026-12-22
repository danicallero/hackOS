import {
  type AccountRemovalAction,
  type AccountRemovalProgress,
  parseAccountRemovalProgress,
} from "@hackos/shared/account-removal";

export type {
  AccountRemovalAction,
  AccountRemovalProgress,
} from "@hackos/shared/account-removal";

const ACCOUNT_REMOVAL_PROGRESS_KEY = "hackos:account-removal-progress";

export interface AccountRemovalEligibility {
  action: AccountRemovalAction;
  reasonCode: string;
  accessRevoked: true;
  operationalHistoryRetained: boolean;
  activeEventConsequences: boolean;
  requiresVenueExit: boolean;
  integrityWarning: boolean;
  securityPinRequired: boolean;
  reauthenticationRequired: boolean;
}

export function accountRemovalRequest(userId: number, action: AccountRemovalAction) {
  return action === "delete"
    ? { method: "DELETE" as const, path: `/api/users/${userId}` }
    : { method: "POST" as const, path: `/api/users/${userId}/anonymize` };
}

/** A fresh key makes every destructive attempt one idempotent operation. */
export function accountRemovalIdempotencyKey(action: AccountRemovalAction): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return `account-${action}-${random}`;
}

/** Its ciphertext may still sit in browsers that used the retired web meal queue. */
const RETIRED_MEAL_QUEUE_DATABASE = "hackos-logistics-offline-queue";

// Clearing whole app namespaces also covers account-scoped keys added later.
export function clearWebAccountData(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("hackos") || key.startsWith("queue-ops-")) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage can throw in private browsing; sign-out must still proceed.
  }
  window.indexedDB?.deleteDatabase(RETIRED_MEAL_QUEUE_DATABASE);
  try {
    window.sessionStorage.clear();
  } catch {
    // Storage can throw in private browsing; sign-out must still proceed.
  }
}

/** Holds no account ID, so a signed-out user can still see a pending venue exit or cleanup after a restart. */
export function saveAccountRemovalProgress(progress: AccountRemovalProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACCOUNT_REMOVAL_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Storage can throw; the account must still be closed.
  }
}

export function readAccountRemovalProgress(): AccountRemovalProgress | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACCOUNT_REMOVAL_PROGRESS_KEY);
    return parseAccountRemovalProgress(raw);
  } catch {
    return null;
  }
}

export function clearAccountRemovalProgress(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACCOUNT_REMOVAL_PROGRESS_KEY);
  } catch {
    // Storage can throw; the signed-out flow must still proceed.
  }
}
