import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ONBOARDING_STEPS, type ResolvedOnboardingStep } from "@hackos/shared/onboarding";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireAuth } from "../../lib/capabilities.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { broadcast } from "../../lib/sse.js";
import { readOnboarding } from "./service.js";

const actionBody = z
  .object({
    action: z.enum(["complete", "skip", "defer", "decline"]),
    deferUntil: z.coerce.date().optional(),
  })
  .strict();

function hasOutstandingRequiredSteps(steps: ResolvedOnboardingStep[]): boolean {
  return steps.some(
    (item) =>
      item.step !== "completion" &&
      item.required &&
      (item.status === "pending" || item.status === "deferred"),
  );
}

type Action = z.infer<typeof actionBody>["action"];

const STATUS_BY_ACTION = {
  complete: "completed",
  skip: "skipped",
  defer: "deferred",
  decline: "declined",
} as const satisfies Record<Action, string>;

/** The table requires a date on every deferral; this one never comes due. */
const OPEN_ENDED = "infinity";

function assertDecisionShape(action: Action, deferUntil: Date | undefined) {
  if (action !== "defer" && deferUntil)
    throw new BadRequestError("deferUntil only applies to defer");
  if (deferUntil && deferUntil <= new Date())
    throw new BadRequestError("deferUntil must be future");
}

async function decidedSteps(client: Queryable, userId: number, eventKey: string) {
  const { rows } = await client.query<{ step: string; status: string }>(
    "SELECT step,status FROM onboarding_step_states WHERE user_id=$1 AND event_key=$2 ORDER BY step",
    [userId, eventKey],
  );
  return rows;
}

interface DecisionContext {
  step: string;
  action: Action;
  resolved: ResolvedOnboardingStep;
  current: Awaited<ReturnType<typeof readOnboarding>>;
  recordedComplete: boolean;
}

/**
 * A step put off with Later is still open: it can be answered, or put off again. Somebody who
 * turned a step down can change their mind and do it.
 */
function isDecidable({
  step,
  action,
  resolved,
  current,
  recordedComplete,
}: DecisionContext): boolean {
  if (resolved.status === "pending" || resolved.status === "deferred") return true;
  const changedTheirMind =
    action === "complete" && (resolved.status === "skipped" || resolved.status === "declined");
  const recordingExistingFact =
    action === "complete" &&
    resolved.status === "completed" &&
    current.facts.complete[step as keyof typeof current.facts.complete] === true &&
    !recordedComplete;
  return (
    changedTheirMind || recordingExistingFact || (step === "networking" && action === "decline")
  );
}

function assertStepAnswerable({ step, action, resolved, current }: DecisionContext) {
  const optingOut = action === "skip" || action === "decline";
  if (step === "mentor_profile" && optingOut && !resolved.actions.includes(action))
    throw new BadRequestError("Mentoring cannot be turned down", {
      code: ERROR_REASONS.ONBOARDING_STEP_REQUIRED,
    });
  if (resolved.required && optingOut)
    throw new BadRequestError("Required step cannot be skipped or declined", {
      code: ERROR_REASONS.ONBOARDING_STEP_REQUIRED,
    });
  if (
    action === "complete" &&
    current.facts.complete[step as keyof typeof current.facts.complete] === false
  )
    throw new BadRequestError("Complete the step's underlying task first", {
      code: ERROR_REASONS.ONBOARDING_FACT_INCOMPLETE,
    });
}

function assertDecisionAllowed(context: DecisionContext) {
  if (!isDecidable(context)) throw new ConflictError("Onboarding step already decided");
  assertStepAnswerable(context);
  const { step, action, current } = context;
  if (step === "completion" && action === "complete" && hasOutstandingRequiredSteps(current.steps))
    throw new BadRequestError("Required onboarding steps are unfinished", {
      code: ERROR_REASONS.ONBOARDING_STEP_REQUIRED,
    });
}

/** H73: the companies a sponsor representative comes with in the current edition. */
async function representedCompanies(userId: number): Promise<{ id: number; name: string }[]> {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT DISTINCT e.id, e.name
       FROM sponsors s
       JOIN enterprises e ON e.id = s.enterprise_id
      WHERE s.user_id = $1 AND e.event_key = current_edition()
      ORDER BY e.name, e.id`,
    [userId],
  );
  return rows;
}

export function registerOnboardingModule(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = routeAccess({ kind: "authenticated" });
  api.get(
    "/api/me/onboarding",
    {
      ...access,
      preHandler: requireAuth,
      schema: {
        summary: "Read my onboarding",
        description:
          "Resumable current-edition onboarding steps, re-evaluated against current attendance, capability, RSVP and profile facts on every request. Every applicable step is listed, finished ones included, so it can be reopened: the RSVP step stays while any answer can still change, and `decided` is false when a step is complete only because of data given elsewhere (the invite form). A step put off or turned down reads `completed` once its task is done. `welcomeMessage` is the organizer's localized welcome text ({es, gl, en}) or null. `companies` lists the current-edition companies the caller represents (id and name, by name), so the journey can say who they come with and where their company work continues; empty for everyone else.",
      },
    },
    async (req) => {
      const userId = req.userId as number;
      const { eventKey, revision, steps, welcomeMessage } = await readOnboarding(pool, userId);
      return {
        eventKey,
        revision,
        steps,
        welcomeMessage,
        companies: await representedCompanies(userId),
      };
    },
  );
  api.put(
    "/api/me/onboarding/:step",
    {
      ...access,
      preHandler: [requireAuth, idempotencyGuard],
      schema: {
        summary: "Decide an onboarding step",
        description:
          "Persist one current-edition step decision with idempotency, row locking and audit. Completion requires all applicable required steps to be finished, including deferred ones. A skipped or declined step can later be completed; any other repeated decision is a 409. Declining networking also withdraws directory visibility and consent in the same transaction; deferring never grants consent. A deferral needs no date: the step stays `deferred` and each client decides when to offer it again. `deferUntil` is optional and kept for released app versions; once it passes the step reads `pending`.",
        params: z.object({ step: z.enum(ONBOARDING_STEPS) }),
        body: actionBody,
      },
    },
    async (req) => {
      const userId = req.userId as number;
      const { step } = req.params;
      const { action, deferUntil } = req.body;
      assertDecisionShape(action, deferUntil);
      const result = await withTransaction(async (client) => {
        // The user lock covers a first decision with no state row to lock yet.
        const lockedUser = await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          userId,
        ]);
        if (!lockedUser.rowCount) throw new NotFoundError("User not found");
        await client.query("SELECT id FROM event_config WHERE id=1 FOR SHARE");
        const current = await readOnboarding(client, userId);
        const resolved = current.steps.find((item) => item.step === step);
        if (!resolved) throw new NotFoundError("Onboarding step not applicable");
        const { rows: previous } = await client.query<{ status: string }>(
          "SELECT status FROM onboarding_step_states WHERE user_id=$1 AND event_key=$2 AND step=$3 FOR UPDATE",
          [userId, current.eventKey, step],
        );
        assertDecisionAllowed({
          step,
          action,
          resolved,
          current,
          recordedComplete: previous[0]?.status === "completed",
        });
        const before = await decidedSteps(client, userId, current.eventKey);
        await client.query(
          `INSERT INTO onboarding_step_states
          (user_id,event_key,step,status,deferred_until,config_revision)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id,event_key,step) DO UPDATE SET
           status=EXCLUDED.status,deferred_until=EXCLUDED.deferred_until,
           config_revision=EXCLUDED.config_revision,decided_at=now()`,
          [
            userId,
            current.eventKey,
            step,
            STATUS_BY_ACTION[action],
            action === "defer" ? (deferUntil ?? OPEN_ENDED) : null,
            current.revision,
          ],
        );
        const declinesNetworking = step === "networking" && action === "decline";
        if (declinesNetworking) {
          await client.query(
            "UPDATE user_public_profiles SET directory_visible=false,consented_at=NULL WHERE user_id=$1",
            [userId],
          );
        }
        // H53: one walkthrough is one entry. Decisions made in a row coalesce
        // (lib/audit.ts) into a single before/after of every decided step.
        await audit(client, {
          actorId: userId,
          entityType: "onboarding_step_state",
          entityId: `${userId}:${current.eventKey}`,
          action: "onboarding.step_decided",
          changedFields: [
            step,
            ...(declinesNetworking ? ["directory_visible", "consented_at"] : []),
          ],
          before: { steps: before },
          after: { steps: await decidedSteps(client, userId, current.eventKey) },
        });
        return readOnboarding(client, userId);
      });
      await broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_SESSION_CHANGED, {});
      return { eventKey: result.eventKey, revision: result.revision, steps: result.steps };
    },
  );
}
