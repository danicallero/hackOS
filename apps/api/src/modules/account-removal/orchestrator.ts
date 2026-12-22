import { withTransaction } from "../../db/pool.js";

import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../runtime/errors.js";

import { type DeletedQueueEntryNotification, notifyDeletedQueueEntries } from "../queue/notify.js";

import { deleteStorageArtifacts, invalidateWalletProviders } from "./artifacts.js";

import { removalDeadlineExpired, removalVenueState } from "./eligibility.js";

import { finalizeAccountRemoval } from "./finalization.js";

import { enqueueRemovalRetry, prepareAccountRemoval } from "./preparation.js";

import type {
  AccountRemovalAction,
  AccountRemovalResult,
  RemovalPreparation,
  RunAccountRemovalOptions,
} from "./types.js";

async function removalLiveState(
  targetId: number,
): Promise<{ gone: boolean; requiresExit: boolean }> {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{
      removal_requires_exit: boolean;
      removal_expires_at: Date | null;
    }>(`SELECT removal_requires_exit, removal_expires_at FROM users WHERE id = $1 FOR UPDATE`, [
      targetId,
    ]);
    if (!rows[0]) return { gone: true, requiresExit: false };
    const venue = await removalVenueState(client, targetId);
    const recoveryExpired = await removalDeadlineExpired(client, rows[0].removal_expires_at);
    if (venue.requiresExit && !recoveryExpired) {
      if (!rows[0].removal_requires_exit) {
        await client.query(`UPDATE users SET removal_requires_exit = true WHERE id = $1`, [
          targetId,
        ]);
      }
      return { gone: false, requiresExit: true };
    }
    if (rows[0].removal_requires_exit) {
      await client.query(`UPDATE users SET removal_requires_exit = false WHERE id = $1`, [
        targetId,
      ]);
    }
    return { gone: false, requiresExit: false };
  });
}

/** H54 */
export async function runAccountRemoval(
  options: RunAccountRemovalOptions,
): Promise<AccountRemovalResult> {
  if (options.actorId === options.targetId && options.source !== "self_service") {
    throw new BadRequestError("You can't anonymize your own account");
  }
  const preparation = await prepareAccountRemoval(options);
  if (!preparation) {
    // Only the bounded retry worker can request this path. A cancellation that
    // won the user-row lock makes the old retry a harmless no-op.
    return { status: "processing", accessRevoked: true };
  }
  const exitPending = await clearExternalArtifacts(options, preparation);
  if (exitPending) return exitPending;
  const liveState = await removalLiveState(preparation.targetId);
  if (liveState.gone) {
    // A concurrent exit completion may have finalized this removal; that race is a success.
    return completedResult(preparation.action);
  }
  if (liveState.requiresExit) {
    return { status: "pending_exit", pendingExit: true, accessRevoked: true };
  }
  return finalizeRemovalTransaction(options, preparation);
}

function completedResult(action: AccountRemovalAction): AccountRemovalResult {
  return action === "anonymize"
    ? { status: "completed", anonymized: true }
    : { status: "completed", deleted: true };
}

async function clearExternalArtifacts(
  options: RunAccountRemovalOptions,
  preparation: RemovalPreparation,
): Promise<AccountRemovalResult | null> {
  try {
    if (!options.skipWalletProviderInvalidation) {
      await invalidateWalletProviders(preparation);
    }
    if (preparation.requiresVenueExit) {
      return { status: "pending_exit", pendingExit: true, accessRevoked: true };
    }
    await deleteStorageArtifacts(preparation);
    return null;
  } catch (error) {
    if (options.scheduleRetry !== false && error instanceof ServiceUnavailableError) {
      await enqueueRemovalRetry(options, preparation.action, preparation.walletPassIds);
    }
    throw error;
  }
}

async function finalizeRemovalTransaction(
  options: RunAccountRemovalOptions,
  preparation: RemovalPreparation,
): Promise<AccountRemovalResult> {
  const deletedQueueEntries: DeletedQueueEntryNotification[] = [];
  try {
    const result = await withTransaction((client) =>
      finalizeAccountRemoval(client, {
        ...options,
        action: preparation.action,
        deletedQueueEntries,
      }),
    );
    await notifyDeletedQueueEntries(deletedQueueEntries);
    return result;
  } catch (error) {
    if (error instanceof NotFoundError) {
      // A concurrent finalization won and the users row is gone.
      return completedResult(preparation.action);
    }
    // Access stays revoked and completion is retried; business conflicts go back to the caller to
    // avoid an unbounded retry loop.
    if (options.scheduleRetry !== false && isRetriableFinalizeFailure(error, options)) {
      await enqueueRemovalRetry(options, preparation.action, preparation.walletPassIds);
    }
    throw error;
  }
}

function isRetriableFinalizeFailure(error: unknown, options: RunAccountRemovalOptions): boolean {
  return !(error instanceof ConflictError) || options.source === "presence_exit_completion";
}
