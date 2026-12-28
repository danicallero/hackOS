import {
  ACCREDITATION_LIVE_ACTIVITY_SUBJECT,
  COUNTDOWN_FLAG_KEYS,
  DEADLINE_LIVE_ACTIVITY_SUBJECT,
  LIVE_ACTIVITY_CONFIG_KINDS,
  LIVE_ACTIVITY_KINDS,
  LIVE_ACTIVITY_LEAD_MINUTES_MAX,
  LIVE_ACTIVITY_LEAD_MINUTES_MIN,
  LIVE_ACTIVITY_MAX_CONCURRENT_MAX,
  LIVE_ACTIVITY_MAX_CONCURRENT_MIN,
  LIVE_ACTIVITY_PROPS_VERSION,
  LIVE_ACTIVITY_TIMING_KEYS,
  LIVE_ACTIVITY_TIMING_RANGES,
  QUEUE_LIVE_ACTIVITY_SUBJECT,
} from "@hackos/shared/live-activities";
import { LANGS } from "@hackos/shared/locale";
import { z } from "zod";

/** #966 */

const languageSchema = z.enum(LANGS as [string, ...string[]]);
const kindSchema = z.enum(Object.values(LIVE_ACTIVITY_KINDS) as [string, ...string[]]);
const deviceIdSchema = z.string().trim().min(1).max(200);
const tokenSchema = z.string().trim().min(1).max(500);

export const upsertDeviceBodySchema = z.object({
  deviceId: deviceIdSchema,
  platform: z.enum(["ios", "android"]),
  pushToStartToken: tokenSchema.nullable().optional(),
  expoPushToken: tokenSchema.nullable().optional(),
  /** null falls back to the account language. */
  language: languageSchema.nullable().optional(),
  /** Omit to keep; new devices start enabled. */
  enabled: z.boolean().optional(),
});

export const deviceResponseSchema = z.object({
  deviceId: z.string(),
  platform: z.enum(["ios", "android"]),
  enabled: z.boolean(),
  language: languageSchema.nullable(),
});

const sessionKeyShape = {
  deviceId: deviceIdSchema,
  kind: kindSchema,
  subject: z.string().trim().min(1).max(100),
};

const SUBJECT_PATTERNS: Record<string, RegExp> = {
  [LIVE_ACTIVITY_KINDS.QUEUE]: new RegExp(`^${QUEUE_LIVE_ACTIVITY_SUBJECT}$`),
  [LIVE_ACTIVITY_KINDS.ACTIVITY]: /^activity:[1-9]\d{0,9}$/,
  [LIVE_ACTIVITY_KINDS.ATTENDEE_ACTIVITY]: /^schedule:[1-9]\d{0,9}$/,
  [LIVE_ACTIVITY_KINDS.DEADLINE]: new RegExp(`^${DEADLINE_LIVE_ACTIVITY_SUBJECT}$`),
  [LIVE_ACTIVITY_KINDS.ACCREDITATION]: new RegExp(`^${ACCREDITATION_LIVE_ACTIVITY_SUBJECT}$`),
};

function subjectMatchesKind(v: { kind: string; subject: string }): boolean {
  return SUBJECT_PATTERNS[v.kind]?.test(v.subject) === true;
}

const subjectRule = {
  message:
    'subject must match its kind: queue "judging", activity "activity:<id>", attendee_activity ' +
    '"schedule:<id>", deadline "deadline", accreditation "accreditation"',
  path: ["subject"],
};

export const upsertSessionBodySchema = z
  .object({
    ...sessionKeyShape,
    /** Android has no per-activity token. */
    activityPushToken: tokenSchema.nullable().optional(),
  })
  .refine(subjectMatchesKind, subjectRule);

export const endSessionBodySchema = z
  .object({
    ...sessionKeyShape,
    /** It comes back only in another phase. */
    phase: z
      .enum([
        "waiting",
        "called",
        "in_room",
        "upcoming",
        "live",
        "open",
        "closing",
        "submitted",
        "presenting",
        "idle",
      ])
      .optional(),
  })
  .refine(subjectMatchesKind, subjectRule);

export const statusResponseSchema = z.object({ status: z.literal(true) });

export const reopenDismissedBodySchema = z.object({ deviceId: deviceIdSchema });

export const reopenDismissedResponseSchema = z.object({
  status: z.literal(true),
  reopened: z.number().int(),
});

export const myLiveActivitiesQuerySchema = z.object({
  language: languageSchema.optional(),
  /** The per-device cut then honors its open and dismissed sessions. */
  deviceId: deviceIdSchema.optional(),
});

const rank = z.number().int().optional();
const isoString = z.string();

const queueLivePropsSchema = z.object({
  v: z.literal(LIVE_ACTIVITY_PROPS_VERSION),
  kind: z.literal("queue"),
  phase: z.enum(["waiting", "called", "in_room"]),
  entryId: z.number().int(),
  challengeTitle: z.string(),
  position: z.number().int().nullable(),
  etaMinutes: z.number().int().nullable(),
  roomName: z.string().nullable(),
  roomLocation: z.string().nullable(),
  calledAt: isoString.nullable().optional(),
  queueTotal: z.number().int().nullable().optional(),
  calledAhead: z.number().int().nullable().optional(),
  otherQueues: z.number().int(),
  url: z.string(),
  labels: z.object({
    position: z.string(),
    wait: z.string(),
    goTo: z.string(),
    inRoom: z.string(),
    moreQueues: z.string().nullable(),
    minutes: z.string(),
    called: z.string().optional(),
    estimating: z.string().optional(),
    soon: z.string().optional(),
    stageInLine: z.string().optional(),
    stageCalled: z.string().optional(),
    stageInRoom: z.string().optional(),
    ahead: z.string().nullable().optional(),
    place: z.string().nullable().optional(),
    about: z.string().optional(),
    aboutHours: z.string().optional(),
    longWait: z.string().optional(),
    calledAgo: z.string().optional(),
    door: z.string().nullable().optional(),
    presenting: z.string().optional(),
  }),
  rank,
  updatedAt: isoString,
});

/** #966: without these the app's foreground refresh sees no change at format boundaries. */
const countdownFlagsShape = Object.fromEntries(
  COUNTDOWN_FLAG_KEYS.map((key) => [key, z.boolean().optional()]),
) as Record<(typeof COUNTDOWN_FLAG_KEYS)[number], z.ZodOptional<z.ZodBoolean>>;

const activityLivePropsSchema = z.object({
  v: z.literal(LIVE_ACTIVITY_PROPS_VERSION),
  kind: z.literal("activity"),
  phase: z.enum(["upcoming", "live"]),
  activityId: z.number().int(),
  name: z.string(),
  category: z.string(),
  location: z.string().nullable(),
  startsAt: isoString,
  endsAt: isoString,
  scanned: z.number().int(),
  accredited: z.number().int().nullable().optional(),
  scanUrl: z.string(),
  url: z.string(),
  labels: z.object({
    startsIn: z.string(),
    scanned: z.string(),
    scan: z.string(),
    endsIn: z.string().optional(),
    live: z.string().optional(),
    startTime: z.string().optional(),
    startsInShort: z.string().optional(),
    timeLeft: z.string().optional(),
    ofPeople: z.string().nullable().optional(),
    ofTotal: z.string().nullable().optional(),
  }),
  ...countdownFlagsShape,
  rank,
  updatedAt: isoString,
});

const attendeeActivityLivePropsSchema = z.object({
  v: z.literal(LIVE_ACTIVITY_PROPS_VERSION),
  kind: z.literal("attendee_activity"),
  phase: z.enum(["upcoming", "live"]),
  scheduleId: z.number().int(),
  name: z.string(),
  category: z.string(),
  location: z.string().nullable(),
  startsAt: isoString,
  endsAt: isoString,
  url: z.string(),
  labels: z.object({
    startsIn: z.string(),
    now: z.string(),
    endsIn: z.string(),
    live: z.string().optional(),
    startTime: z.string().optional(),
    startsInShort: z.string().optional(),
  }),
  ...countdownFlagsShape,
  rank,
  updatedAt: isoString,
});

const deadlineLivePropsSchema = z.object({
  v: z.literal(LIVE_ACTIVITY_PROPS_VERSION),
  kind: z.literal("deadline"),
  phase: z.enum(["open", "closing", "submitted"]),
  startsAt: isoString.nullable(),
  endsAt: isoString,
  submission: z.enum(["submitted", "draft"]).nullable(),
  projectName: z.string().nullable(),
  url: z.string(),
  labels: z.object({
    title: z.string(),
    closesIn: z.string(),
    submitted: z.string(),
    notSubmitted: z.string(),
    timeLeft: z.string().optional(),
    titleShort: z.string().optional(),
    draft: z.string().optional(),
  }),
  ...countdownFlagsShape,
  rank,
  updatedAt: isoString,
});

const accreditationLivePropsSchema = z.object({
  v: z.literal(LIVE_ACTIVITY_PROPS_VERSION),
  kind: z.literal("accreditation"),
  phase: z.literal("live"),
  accredited: z.number().int(),
  eligible: z.number().int(),
  inside: z.number().int().nullable(),
  recentArrivals: z.number().int(),
  endsAt: isoString,
  scanUrl: z.string(),
  url: z.string(),
  labels: z.object({
    title: z.string(),
    accredited: z.string(),
    inside: z.string(),
    lastTenMinutes: z.string(),
    scan: z.string(),
    ofPeople: z.string().nullable().optional(),
    ofTotal: z.string().nullable().optional(),
    timeLeft: z.string().optional(),
  }),
  ...countdownFlagsShape,
  rank,
  updatedAt: isoString,
});

export const myLiveActivitiesResponseSchema = z.object({
  judgingWindowOpen: z.boolean(),
  queue: queueLivePropsSchema.nullable(),
  activities: z.array(activityLivePropsSchema),
  attendeeActivities: z.array(attendeeActivityLivePropsSchema),
  deadline: deadlineLivePropsSchema.nullable(),
  accreditation: accreditationLivePropsSchema.nullable(),
  maxConcurrent: z.number().int(),
});

const configKindSchema = z.enum(LIVE_ACTIVITY_CONFIG_KINDS);

export const liveActivitySettingsSchema = z.object({
  maxConcurrent: z.number().int(),
  leadMinutes: z.number().int(),
  defaultLeadMinutes: z.number().int(),
  leadMinutesCustom: z.boolean(),
  timings: z.object(
    Object.fromEntries(
      LIVE_ACTIVITY_TIMING_KEYS.map((key) => [
        key,
        z.object({ value: z.number().int(), default: z.number().int(), custom: z.boolean() }),
      ]),
    ) as Record<
      (typeof LIVE_ACTIVITY_TIMING_KEYS)[number],
      z.ZodObject<{ value: z.ZodNumber; default: z.ZodNumber; custom: z.ZodBoolean }>
    >,
  ),
  kinds: z.array(
    z.object({
      kind: configKindSchema,
      enabled: z.boolean(),
      priority: z.number().int(),
      roleIds: z.array(z.number().int()),
      requiredCapability: z.string().nullable(),
    }),
  ),
  roles: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

/** Array order is the priority. */
export const putLiveActivitySettingsBodySchema = z
  .object({
    maxConcurrent: z
      .number()
      .int()
      .min(LIVE_ACTIVITY_MAX_CONCURRENT_MIN)
      .max(LIVE_ACTIVITY_MAX_CONCURRENT_MAX),
    leadMinutes: z
      .number()
      .int()
      .min(LIVE_ACTIVITY_LEAD_MINUTES_MIN)
      .max(LIVE_ACTIVITY_LEAD_MINUTES_MAX)
      .nullable()
      .optional(),
    timings: z
      .object(
        Object.fromEntries(
          LIVE_ACTIVITY_TIMING_KEYS.map((key) => [
            key,
            z
              .number()
              .int()
              .min(LIVE_ACTIVITY_TIMING_RANGES[key].min)
              .max(LIVE_ACTIVITY_TIMING_RANGES[key].max)
              .nullable()
              .optional(),
          ]),
        ) as Record<
          (typeof LIVE_ACTIVITY_TIMING_KEYS)[number],
          z.ZodOptional<z.ZodNullable<z.ZodNumber>>
        >,
      )
      .strict()
      .optional(),
    kinds: z
      .array(
        z
          .object({
            kind: configKindSchema,
            enabled: z.boolean(),
            roleIds: z.array(z.number().int().positive()).max(500),
          })
          .strict(),
      )
      .length(LIVE_ACTIVITY_CONFIG_KINDS.length),
  })
  .strict()
  .refine((body) => new Set(body.kinds.map((k) => k.kind)).size === body.kinds.length, {
    message: "kinds must list every Live Activity kind exactly once",
    path: ["kinds"],
  });

const kindPreferenceSchema = z.object({ kind: configKindSchema, enabled: z.boolean() }).strict();

export const myLiveActivityPreferencesSchema = z.object({
  kinds: z.array(kindPreferenceSchema),
  customOrder: z.boolean(),
});

const kindOrderSchema = z
  .array(configKindSchema)
  .min(1)
  .max(LIVE_ACTIVITY_CONFIG_KINDS.length)
  .refine((kinds) => new Set(kinds).size === kinds.length, {
    message: "order must list each Live Activity kind at most once",
  });

/** `null` order = organizer order; unlisted kinds keep their choice. */
export const putMyLiveActivityPreferencesBodySchema = z
  .object({
    kinds: z.array(kindPreferenceSchema).min(1).max(LIVE_ACTIVITY_CONFIG_KINDS.length).optional(),
    order: kindOrderSchema.nullable().optional(),
  })
  .strict()
  .refine((body) => body.kinds !== undefined || body.order !== undefined, {
    message: "send kinds, order or both",
  })
  .refine(
    (body) => !body.kinds || new Set(body.kinds.map((k) => k.kind)).size === body.kinds.length,
    { message: "kinds must list each Live Activity kind at most once", path: ["kinds"] },
  );
