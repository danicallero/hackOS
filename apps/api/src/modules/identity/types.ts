import type { GoogleObjectType } from "../logistics/wallet-passes.js";

export type AccountRemovalAction = "delete" | "anonymize";

interface GoogleWalletObjectRef {
  objectId: string;
  objectType: GoogleObjectType;
}

export type AccountRemovalEligibility = {
  action: AccountRemovalAction;
  reasonCode: "fresh_account" | "operational_history" | "inconsistent_operational_reference";
  accessRevoked: true;
  operationalHistoryRetained: boolean;
  activeEventConsequences: boolean;
  requiresVenueExit: boolean;
  integrityWarning: boolean;
  securityPinRequired: boolean;
  reauthenticationRequired: boolean;
};

export interface UserRemovalRow {
  id: number;
  email: string;
  email_verified: boolean;
  name: string | null;
  surname: string | null;
  dni: string | null;
  is_test_account: boolean;
  badge_id: string | null;
  badge_event_key: string | null;
  account_state: "active" | "removal_pending";
  removal_action: AccountRemovalAction | null;
  removal_requires_exit: boolean;
  removal_expires_at: Date | null;
  removal_idempotency_key: string | null;
}

export interface RemovalPreparation {
  targetId: number;
  action: AccountRemovalAction;
  walletPassIds: number[];
  uploadPrefixes: string[];
  exportPrefixes: string[];
  storageKeys: string[];
  googleWalletObjectIds: GoogleWalletObjectRef[];
  appleWalletPushTokens: string[];
  requiresVenueExit: boolean;
}

export interface RunAccountRemovalOptions {
  targetId: number;
  actorId: number | null;
  source: string;
  reason?: string;
  securityPin?: string;
  reauthenticationPassword?: string;
  allowPasswordlessReauthentication?: boolean;
  sessionToken?: string | null;
  requestedAction?: AccountRemovalAction;
  scheduleRetry?: boolean;
  preserveIdempotency?: {
    key: string;
    scope: string;
    completionScope: string;
  };
  retryOnlyPending?: boolean;
  skipWalletProviderInvalidation?: boolean;
}

export type AccountRemovalResult =
  | { status: "completed"; deleted: true; anonymized?: never }
  | { status: "completed"; anonymized: true; deleted?: never }
  | { status: "pending_exit"; pendingExit: true; accessRevoked: true }
  | { status: "processing"; accessRevoked: true };

export type OperationalSignals = {
  accredited: boolean;
  hasIntegritySignals: boolean;
};

export type RemovalVenueState = {
  open: boolean;
  requiresExit: boolean;
  /** H24 */
  expired: boolean;
};

export type PendingAccountRemovalStatus =
  | { status: "active" }
  | {
      status: "pending_exit";
      action: "anonymize";
      expiresAt: string;
      canCancel: true;
    }
  | {
      status: "processing";
      action: AccountRemovalAction;
      expiresAt: string | null;
      canCancel: false;
    };

export type WalletArtifacts = Pick<
  RemovalPreparation,
  "walletPassIds" | "googleWalletObjectIds" | "appleWalletPushTokens"
>;

export type RemovalRetryJob = Omit<
  RunAccountRemovalOptions,
  | "scheduleRetry"
  | "reauthenticationPassword"
  | "retryOnlyPending"
  | "skipWalletProviderInvalidation"
> & {
  requestedAction: AccountRemovalAction;
  retryOnlyPending: true;
  walletPassIds: number[];
};

export type AnonymousAuditValue = string | number | boolean | Array<string | number | boolean>;

export type AnonymousAuditField = {
  applicationId: number;
  applicationFormVersion: number;
  fieldKey: string;
  dimension: string | null;
  fieldKind: string;
  value: AnonymousAuditValue;
};
