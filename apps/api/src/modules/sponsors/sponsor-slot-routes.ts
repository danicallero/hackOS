import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { ForbiddenError, UnauthorizedError } from "../../runtime/errors.js";
import { scheduleBody } from "../logistics/schemas.js";
import {
  enterpriseAccessFor,
  enterpriseAccessPolicy,
  requireEnterpriseAccess,
  requireSponsorPortalAccess,
} from "../sponsor-access/access.js";
import { isSponsorPageShared } from "../sponsor-access/pages.js";
import {
  assignmentOptions,
  assignSlot,
  claimSlot,
  createActivity,
  deleteActivity,
  getClaimLimit,
  listActivities,
  listCompanyClaimLimits,
  listOtherCompanyActivities,
  listSlotsForEnterprise,
  listSponsorProgramme,
  placeInSlot,
  releaseSlot,
  setClaimLimit,
  setCompanyClaimLimit,
  updateActivity,
} from "./sponsor-slots.js";

const id = z.coerce.number().int().positive();
const enterpriseParams = z.object({ id });
const slotParams = z.object({ id, scheduleId: id });
const activityParams = z.object({ id, activityId: id });
const companyLimit = z.object({ claimLimit: z.number().int().min(1).max(50).nullable() });
const slotSettings = z.object({ claimLimit: z.number().int().min(1).max(50) });

/** Meals are the organisation's call: everyone is entitled to them. */
const activityKinds = ACTIVITY_KINDS.filter((kind) => !isMealActivityKind(kind));

const activityBody = z
  .object({
    title: scheduleBody.shape.title,
    description: scheduleBody.shape.description,
    type: z.enum(activityKinds as [string, ...string[]]).optional(),
    guestSpeakers: scheduleBody.shape.guestSpeakers,
    speakerUserIds: scheduleBody.shape.speakerUserIds,
    scheduleId: z.number().int().positive().optional(),
  })
  .strict();

const newActivityBody = activityBody.extend({
  titleLanguage: scheduleBody.shape.titleLanguage,
});

function actor(userId: number | null): number {
  if (userId == null) throw new UnauthorizedError();
  return userId;
}

/** H68: whoever assigns the slots places a company's talk without spending its claims. */
async function assignsAsStaff(request: FastifyRequest): Promise<boolean> {
  return (
    enterpriseAccessFor(request) === "admin" &&
    (await userHasCapability(getRequestAuthorizationContext(request), CAPABILITIES.SCHEDULE_MANAGE))
  );
}

const requireSharedActivities: preHandlerHookHandler = async (request) => {
  const manager = await userHasCapability(
    getRequestAuthorizationContext(request),
    CAPABILITIES.SPONSORS_MANAGE,
  );
  if (!manager && !(await isSponsorPageShared("schedule"))) {
    throw new ForbiddenError("Talks are not visible to other companies");
  }
};

export function registerSponsorSlotRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const scheduleManage = requireCapability(CAPABILITIES.SCHEDULE_MANAGE);
  const manage = routeAccess({ kind: "capability", capability: CAPABILITIES.SCHEDULE_MANAGE });
  const locator = { source: "params", field: "id" } as const;
  const enterprise = requireEnterpriseAccess(locator);
  const member = routeAccess({
    kind: "contextual",
    policy: enterpriseAccessPolicy.name,
    resource: locator,
  });

  typed.get(
    "/api/schedule/slot-settings",
    {
      ...manage,
      preHandler: scheduleManage,
      schema: {
        summary: "Read the slot claim limit",
        description: "How many slots each company may claim in this edition (H68).",
        response: { 200: slotSettings },
      },
    },
    async () => ({ claimLimit: await getClaimLimit() }),
  );

  typed.put(
    "/api/schedule/slot-settings",
    {
      ...manage,
      preHandler: scheduleManage,
      schema: {
        body: slotSettings,
        summary: "Set the slot claim limit",
        description:
          "Slots each company may claim (H68). Lowering it keeps existing claims. Audited.",
      },
    },
    async (req) => setClaimLimit(actor(req.userId), req.body.claimLimit),
  );

  typed.get(
    "/api/schedule/slot-settings/enterprises",
    {
      ...manage,
      preHandler: scheduleManage,
      schema: {
        summary: "List the companies' own slot claim limits",
        description:
          "Every company of the edition with the cap staff gave it, or null when it follows the edition limit (H68).",
      },
    },
    async () => listCompanyClaimLimits(),
  );

  typed.put(
    "/api/schedule/slot-settings/enterprises/:id",
    {
      ...manage,
      preHandler: scheduleManage,
      schema: {
        params: enterpriseParams,
        body: companyLimit,
        summary: "Set one company's slot claim limit",
        description:
          "Replaces the edition limit for this company; null goes back to it. Lowering it keeps existing claims. Audited (H68).",
      },
    },
    async (req) => setCompanyClaimLimit(actor(req.userId), req.params.id, req.body.claimLimit),
  );

  typed.get(
    "/api/schedule/sponsor-slots",
    {
      ...routeAccess({
        kind: "capability",
        anyOf: [CAPABILITIES.SCHEDULE_MANAGE, CAPABILITIES.SPONSORS_MANAGE],
      }),
      preHandler: requireAnyCapability(CAPABILITIES.SCHEDULE_MANAGE, CAPABILITIES.SPONSORS_MANAGE),
      schema: {
        summary: "List every company's slots and activities",
        description:
          "The organisation's view of the viewed edition: every slot with its holder and content, every company's activities, placed or not, each with its `enterprise`, and the `references` companies see. `companies` lists those whose talks the caller may write (`sponsors:manage`; empty otherwise), with the representatives who can speak, `talksLeft` and `claimsLeft`, null when the caller also holds `schedule:manage` and so assigns slots outside the cap. For `schedule:manage`, which assigns the slots, or `sponsors:manage`, which can already open each company's (H68, H69). Within the review-fixture boundary.",
      },
    },
    async (req) => {
      const context = getRequestAuthorizationContext(req);
      return listSponsorProgramme(actor(req.userId), {
        editsTalks: await userHasCapability(context, CAPABILITIES.SPONSORS_MANAGE),
        assignsSlots: await userHasCapability(context, CAPABILITIES.SCHEDULE_MANAGE),
      });
    },
  );

  typed.get(
    "/api/schedule/:id/assignment-options",
    {
      ...manage,
      preHandler: scheduleManage,
      schema: {
        params: enterpriseParams,
        summary: "List assignment options",
        description:
          "Visible companies and their unplaced activities or activity in this slot, each with what it says, plus what the slot says when empty; each speaker has a `photoUrl`, null without a readable photo (H68, H69).",
      },
    },
    async (req) => assignmentOptions(req.params.id, getRequestAuthorizationContext(req)),
  );

  typed.put(
    "/api/schedule/:id/assignment",
    {
      ...manage,
      preHandler: [scheduleManage, idempotencyGuard],
      schema: {
        params: enterpriseParams,
        body: z
          .object({
            enterpriseId: z.number().int().positive().nullable(),
            activityId: z.number().int().positive().nullable().optional(),
          })
          .strict(),
        summary: "Assign a sponsor slot",
        description:
          "Assign or release a slot, optionally placing an activity belonging to the company; staff bypass claim limits (H68, H69). Audited.",
      },
    },
    async (req) =>
      assignSlot(actor(req.userId), req.params.id, req.body.enterpriseId, req.body.activityId),
  );

  typed.post(
    "/api/schedule/:id/release",
    {
      ...manage,
      preHandler: [scheduleManage, idempotencyGuard],
      schema: {
        params: enterpriseParams,
        summary: "Release a claimed slot",
        description:
          "Frees the slot and restores what it said before an activity was placed; the company keeps the activity (H68). A free slot answers 200.",
      },
    },
    async (req) => releaseSlot(actor(req.userId), req.params.id, null),
  );

  typed.get(
    "/api/sponsor-activities",
    {
      ...routeAccess({ kind: "contextual", policy: "sponsor-portal-access" }),
      preHandler: [requireSponsorPortalAccess, requireSharedActivities],
      schema: {
        querystring: z.object({ enterpriseId: id.optional() }).strict(),
        summary: "List other companies' activities",
        description:
          "Other companies' activities that have a slot in the viewed edition, with title, description, type, speaker names and `enterprise`. Without `enterpriseId` every company the caller represents is left out; with it only that one, so a representative of several companies sees the others' talks while planning for one. Representatives need the talks page to be shared; sponsor managers always can. One without a slot is a draft, private to its company and the organisation (H69, H71).",
      },
    },
    async (req) => listOtherCompanyActivities(actor(req.userId), req.query.enterpriseId),
  );

  typed.get(
    "/api/enterprises/:id/slots",
    {
      ...member,
      preHandler: enterprise,
      schema: {
        params: enterpriseParams,
        summary: "List the slots as a company sees them",
        description:
          "Free slots and the company's own with their content; other companies' only with time, place and holder. `claimsLeft` is how many more the company may claim and `talksLeft` how many more activities it may create. `references` are the items staff marked to show as context, such as meals (H68).",
      },
    },
    async (req) => listSlotsForEnterprise(req.params.id),
  );

  typed.post(
    "/api/enterprises/:id/slots/:scheduleId/claim",
    {
      ...member,
      preHandler: [enterprise, idempotencyGuard],
      schema: {
        params: slotParams,
        body: z.object({ activityId: z.number().int().positive().optional() }).strict().nullish(),
        summary: "Claim a slot",
        description:
          "One company wins each slot, optionally placing an activity in it. 409 when it is taken, the company reached its limit or the activity is in another slot (H68). The limit does not bind a caller holding both `sponsors:manage` and `schedule:manage`.",
      },
    },
    async (req) =>
      claimSlot(
        actor(req.userId),
        req.params.id,
        req.params.scheduleId,
        req.body?.activityId,
        await assignsAsStaff(req),
      ),
  );

  typed.put(
    "/api/enterprises/:id/slots/:scheduleId/activity",
    {
      ...member,
      preHandler: [enterprise, idempotencyGuard],
      schema: {
        params: slotParams,
        body: z.object({ activityId: z.number().int().positive() }).strict(),
        summary: "Place an activity in a held slot",
        description:
          "Puts the activity into a slot the company holds, taking out whichever was there. Time and place stay (H68). 403 when the company does not hold the slot.",
      },
    },
    async (req) =>
      placeInSlot(actor(req.userId), req.params.id, req.params.scheduleId, req.body.activityId),
  );

  typed.post(
    "/api/enterprises/:id/slots/:scheduleId/release",
    {
      ...member,
      preHandler: [enterprise, idempotencyGuard],
      schema: {
        params: slotParams,
        summary: "Release the company's slot",
        description:
          "Frees the slot and restores what the organisation had defined, keeping the activity (H68).",
      },
    },
    async (req) => releaseSlot(actor(req.userId), req.params.scheduleId, req.params.id),
  );

  typed.get(
    "/api/enterprises/:id/activities",
    {
      ...member,
      preHandler: enterprise,
      schema: {
        params: enterpriseParams,
        summary: "List a company's activities",
        description: "The company's activities, placed or not (H69).",
      },
    },
    async (req) => listActivities(req.params.id),
  );

  typed.post(
    "/api/enterprises/:id/activities",
    {
      ...member,
      preHandler: [enterprise, idempotencyGuard],
      schema: {
        params: enterpriseParams,
        body: newActivityBody,
        summary: "Create an activity",
        description:
          "The company's talk or activity. Without `scheduleId` it is a draft: it takes no slot, spends no claim and only the company and the organisation read it. Drafts included, a company has at most as many activities as slots it can hold, its claim limit plus those staff gave it: 409 `sponsor_activity_limit` past that, for staff too. With `scheduleId` it also claims that slot, or uses it if already held, and places the activity there in one step: 409 when the slot is taken or the company has no claims left, and then nothing is created (H68, H69). The limit does not bind a caller holding both `sponsors:manage` and `schedule:manage`. Speakers with an account must belong to the company.",
      },
    },
    async (req) =>
      createActivity(actor(req.userId), req.params.id, req.body, await assignsAsStaff(req)),
  );

  typed.patch(
    "/api/enterprises/:id/activities/:activityId",
    {
      ...member,
      preHandler: [enterprise, idempotencyGuard],
      schema: {
        params: activityParams,
        body: activityBody.partial(),
        summary: "Edit an activity",
        description:
          "Applied directly, and to the schedule item while placed (H69). `scheduleId` gives a draft its slot, or moves it to another one in the same step: the new one is claimed and the old one released, or neither changes (409 when taken or, for a draft, when the company has no claims left). Publication, audiences and scanning are not accepted.",
      },
    },
    async (req) =>
      updateActivity(
        actor(req.userId),
        req.params.id,
        req.params.activityId,
        req.body,
        await assignsAsStaff(req),
      ),
  );

  typed.delete(
    "/api/enterprises/:id/activities/:activityId",
    {
      ...member,
      preHandler: enterprise,
      schema: {
        params: activityParams,
        summary: "Delete an activity",
        description: "409 while the activity is placed in a slot (H68).",
      },
    },
    async (req) => deleteActivity(actor(req.userId), req.params.id, req.params.activityId),
  );
}
