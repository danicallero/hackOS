import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  EVENT_DATE_FIELDS,
  type EventDateField,
  type EventDates,
  eventDateOrderIssues,
  resolveFollowingDates,
} from "@hackos/shared/event-dates";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { lockEventSettings, readEventSettings } from "../../lib/event-info.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { requestLiveActivitySync } from "../../lib/live-activities-kick.js";
import { routeAccessOption as routeAccess } from "../../lib/route-policy.js";
import { broadcast } from "../../lib/sse.js";
import { BadRequestError } from "../../runtime/errors.js";
import { readApplicationWindows, saveApplicationWindow } from "../applications/windows.js";
import { propagateEventConfigChange } from "../editions/propagate.js";
import { saveQueueSettings } from "../queue/settings.js";
import { readEventReminder } from "../reminders/event-reminders.js";
import { assertFieldCapabilities, readJudgingWindow, saveEventConfig } from "./routes.js";

const instant = z.coerce.date().nullable().optional();

const eventDatesBody = z
  .object({
    ...(Object.fromEntries(EVENT_DATE_FIELDS.map((field) => [field, instant])) as Record<
      EventDateField,
      typeof instant
    >),
    showStartCountdown: z.boolean().optional(),
    applications: z
      .array(
        z.object({ id: z.number().int().positive(), openAt: instant, closeAt: instant }).strict(),
      )
      .max(200)
      .refine((forms) => new Set(forms.map((form) => form.id)).size === forms.length, {
        message: "Each application form can appear once",
      })
      .optional(),
  })
  .strict();

type EventDatesBody = z.infer<typeof eventDatesBody>;

const DATES_CAPABILITIES = [
  CAPABILITIES.EVENT_MANAGE,
  CAPABILITIES.PRESENCE_MANAGE,
  CAPABILITIES.QUEUE_ADMIN,
  CAPABILITIES.APPLICATIONS_MANAGE,
] as const;

async function readEventDates(db: Queryable, withApplications: boolean) {
  const config = await readEventSettings(db, "current");
  const judging = await readJudgingWindow(db);
  return {
    name: config.name,
    timezone: config.timezone,
    showStartCountdown: config.show_start_countdown,
    eventReminder: await readEventReminder(db),
    eventStartsAt: config.event_starts_at,
    eventEndsAt: config.event_ends_at,
    presenceAutoEntryAt: config.presence_auto_entry_at,
    hackingStartsAt: config.hacking_starts_at,
    hackingEndsAt: config.hacking_ends_at,
    projectDraftsOpenAt: config.project_drafts_open_at,
    projectSubmissionsCloseAt: config.project_submissions_close_at,
    helpersStartAt: config.helpers_start_at,
    helpersEndAt: config.helpers_end_at,
    projectGalleryOpensAt: config.project_gallery_opens_at,
    judgingStartsAt: judging.judging_starts_at,
    judgingEndsAt: judging.judging_ends_at,
    applications: withApplications ? await readApplicationWindows(db) : [],
  };
}

type StoredDates = Awaited<ReturnType<typeof readEventDates>>;

function toMilliseconds(stored: StoredDates): EventDates {
  const reminder = stored.eventReminder;
  const values: Record<EventDateField, string | Date | null> = {
    ...stored,
    eventReminderScheduledAt: reminder?.status === "scheduled" ? reminder.scheduled_at : null,
  };
  return Object.fromEntries(
    EVENT_DATE_FIELDS.map((field) => {
      const value = values[field];
      return [field, value === null ? null : new Date(value).getTime()];
    }),
  ) as EventDates;
}

/** An already broken order must not block someone who cannot edit it (H8). */
function assertDateOrder(before: EventDates, patch: EventDatesBody): void {
  const after = { ...before };
  for (const field of EVENT_DATE_FIELDS) {
    const value = patch[field];
    if (value !== undefined) after[field] = value?.getTime() ?? null;
  }
  const [was, is] = [resolveFollowingDates(before), resolveFollowingDates(after)];
  const issue = eventDateOrderIssues(after).find(
    ({ earlier, later }) => was[earlier] !== is[earlier] || was[later] !== is[later],
  );
  if (issue)
    throw new BadRequestError(`${issue.later} must be after ${issue.earlier}`, { ...issue });
}

async function saveEventDates(client: PoolClient, actorId: number, body: EventDatesBody) {
  const { judgingStartsAt, judgingEndsAt, applications, ...event } = body;
  await lockEventSettings(client);
  assertDateOrder(toMilliseconds(await readEventDates(client, false)), body);

  const saved =
    Object.keys(event).length > 0 ? await saveEventConfig(client, actorId, event) : null;
  const judgingChanged = judgingStartsAt !== undefined || judgingEndsAt !== undefined;
  if (judgingChanged) {
    await saveQueueSettings(client, actorId, {
      scheduleStartAt: judgingStartsAt,
      scheduleEndAt: judgingEndsAt,
    });
  }
  // A fixed lock order avoids deadlocks between simultaneous saves.
  for (const form of [...(applications ?? [])].sort((a, b) => a.id - b.id)) {
    await saveApplicationWindow(client, actorId, form);
  }
  return { saved, judgingChanged };
}

/** H11, H17, H24, H39, H47, H52 */
export function registerEventDatesRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const access = { kind: "capability", anyOf: DATES_CAPABILITIES } as const;

  r.get(
    "/api/event/dates",
    {
      ...routeAccess({ ...access, edition: "current" }),
      preHandler: requireAnyCapability(...DATES_CAPABILITIES),
      schema: {
        summary: "Read every event date",
        description:
          "The event's calendar in one read: doors open and end, common entry time, hacking and judging windows, project phases, the dates between which the support team can state its hours, gallery opening, pre-event email and, for `applications:manage`, each application form's window (empty otherwise). `projectDraftsOpenAt` and `projectSubmissionsCloseAt` are null while they follow the hacking window, and so are `helpersStartAt` and `helpersEndAt`.",
      },
    },
    async (req) =>
      readEventDates(
        pool,
        await userHasCapability(
          getRequestAuthorizationContext(req),
          CAPABILITIES.APPLICATIONS_MANAGE,
        ),
      ),
  );

  r.patch(
    "/api/event/dates",
    {
      ...routeAccess({ ...access, edition: "current" }),
      preHandler: [requireAnyCapability(...DATES_CAPABILITIES), idempotencyGuard],
      schema: {
        summary: "Save event dates together",
        description:
          "Saves any subset of the event's dates, the start countdown switch and application windows in one transaction: either all of them are stored and audited or none is. Omitted fields keep their value; null clears. Each field needs its owner's capability (`event:manage`, `presence:manage` for the entry time, `queue:admin` for judging, `applications:manage` for application windows) and a 403 names the missing ones. A 400 names the pair (`later`, `earlier`) when an end is not after its start, project submissions do not close after creation opens, the support team does not end after it starts, or the email is not before the event starts.",
        body: eventDatesBody,
      },
    },
    async (req) => {
      const authorization = getRequestAuthorizationContext(req);
      await assertFieldCapabilities(authorization, req.body);
      const { saved, judgingChanged } = await withTransaction((client) =>
        saveEventDates(client, req.userId as number, req.body),
      );

      if (saved) await propagateEventConfigChange(saved.current, saved.row);
      // H38: the judging window gates the queue Live Activity.
      if (judgingChanged) await requestLiveActivitySync();
      if (req.body.applications?.length) {
        await broadcast(SSE_TOPICS.APPLICATIONS, EVENTS.DOMAIN_CHANGED, {});
      }
      return readEventDates(
        pool,
        await userHasCapability(authorization, CAPABILITIES.APPLICATIONS_MANAGE),
      );
    },
  );
}
