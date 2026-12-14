import { CAPABILITIES } from "@hackos/shared/capabilities";
import { SSE_TOPICS } from "@hackos/shared/events";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { type AuthorizationContext, userHasCapability } from "../../lib/capabilities.js";
import { ForbiddenError, UnauthorizedError } from "../../lib/errors.js";
import { hasEventAccess } from "../identity/role.js";

export const scopedRefreshTopic = z.enum([
  SSE_TOPICS.APPLICATIONS,
  SSE_TOPICS.PROJECTS,
  SSE_TOPICS.IDENTITY,
  SSE_TOPICS.SPONSORS,
  SSE_TOPICS.LOGISTICS,
  SSE_TOPICS.AUDIT,
  SSE_TOPICS.TV,
  SSE_TOPICS.DIRECTORY,
  SSE_TOPICS.HELPDESK,
]);

const logisticsRefreshCapabilities = [
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.PRESENCE_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
  CAPABILITIES.LOGISTICS_STATS,
  CAPABILITIES.INTOLERANCES_MANAGE,
  CAPABILITIES.SCHEDULE_READ,
  CAPABILITIES.SCHEDULE_MANAGE,
] as const;

const helpdeskRefreshCapabilities = [
  CAPABILITIES.HELPDESK_OFFER,
  CAPABILITIES.HELPDESK_REQUEST,
  CAPABILITIES.HELPDESK_COVERAGE,
] as const;

type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];
type RefreshTopic = z.infer<typeof scopedRefreshTopic>;

async function requireCapability(
  context: AuthorizationContext,
  capability: Capability,
): Promise<void> {
  if (await userHasCapability(context, capability)) return;
  throw new ForbiddenError(`Missing capability: ${capability}`, { capability });
}

async function requireAnyCapability(
  context: AuthorizationContext,
  capabilities: readonly Capability[],
  message: string,
): Promise<void> {
  for (const capability of capabilities) {
    if (await userHasCapability(context, capability)) return;
  }
  throw new ForbiddenError(message, { capabilities });
}

type TopicGuard = (userId: number, context: AuthorizationContext) => Promise<void>;

const TOPIC_GUARDS: Partial<Record<RefreshTopic, TopicGuard>> = {
  [SSE_TOPICS.AUDIT]: (_userId, context) => requireCapability(context, CAPABILITIES.AUDIT_READ),
  [SSE_TOPICS.TV]: (_userId, context) => requireCapability(context, CAPABILITIES.TV_CONTROL),
  // The signal is payload-free. Every event attendee owns a public profile
  // preview and a diary of saved profiles (#934, #935), so event access is
  // what subscribing requires.
  [SSE_TOPICS.DIRECTORY]: async (userId) => {
    if (!(await hasEventAccess(pool, userId))) {
      throw new ForbiddenError("Public profiles are only available to event attendees");
    }
  },
  // Payload-free; any help desk role may refresh its helper, inbox or
  // coverage view (H61-H67). Accepted mentors without the capability yet
  // refetch their own profile on focus instead.
  [SSE_TOPICS.HELPDESK]: (_userId, context) =>
    requireAnyCapability(context, helpdeskRefreshCapabilities, "Missing help desk capability"),
  [SSE_TOPICS.LOGISTICS]: (_userId, context) =>
    requireAnyCapability(
      context,
      logisticsRefreshCapabilities,
      "Missing logistics read capability",
    ),
};

export async function requireScopedRefreshAccess(
  userId: number | null,
  topic: RefreshTopic,
  context: AuthorizationContext,
): Promise<void> {
  if (userId == null) throw new UnauthorizedError();
  await TOPIC_GUARDS[topic]?.(userId, context);
}
