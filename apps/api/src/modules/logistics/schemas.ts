import { ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import { ATTENDANCE_KINDS } from "@hackos/shared/onboarding";
import { LEGACY_SCHEDULE_AUDIENCES } from "@hackos/shared/schedule-form";
import { z } from "zod";
import { optionalPageQuery } from "../../lib/pagination.js";
import { PERSON_FIELDS } from "./people.js";

export const idParamSchema = z.object({ id: z.coerce.number().int().positive() });
export const activityIdParam = z.object({ id: z.coerce.number().int().positive() });
export const userIdParam = z.object({ userId: z.coerce.number().int().positive() });

export const lookupBody = z.object({ ticketToken: z.string().min(1) });
export const lookupUserBody = z.object({ userId: z.coerce.number().int().positive() });

export const personSearchBody = z.object({
  q: z.string().min(1).max(200),
  fields: z.array(z.enum(PERSON_FIELDS)).min(1).optional(),
});

export const checkInBody = z.object({
  ticketToken: z.string().min(1),
  badgeId: z.string().min(1),
  method: z.enum(["qr", "manual", "nfc"]).default("qr"),
  assignedAt: z.coerce.date().optional(),
});

export const checkInUserBody = z.object({
  userId: z.coerce.number().int().positive(),
  badgeId: z.string().min(1),
  method: z.enum(["qr", "manual", "nfc"]).default("manual"),
  attendeeRole: z.enum(["participant", "mentor"]).optional(),
  assignedAt: z.coerce.date().optional(),
});

export const rotateBody = z
  .object({
    userId: z.coerce.number().int().positive().optional(),
    currentBadgeId: z.string().min(1).optional(),
    newBadgeId: z.string().min(1),
    reason: z.string().min(1).optional(),
    assignedAt: z.coerce.date().optional(),
  })
  .refine((b) => b.userId != null || b.currentBadgeId != null, {
    message: "Provide userId or currentBadgeId",
  });

export const removeBadgeBody = z.object({
  userId: z.coerce.number().int().positive(),
  reason: z.string().min(1).optional(),
});

export const presenceLookupBody = z.object({ badgeId: z.string().min(1) });

export const presenceScanBody = z.object({
  badgeId: z.string().min(1),
  kind: z.enum(["in", "out"]),
  scannedAt: z.coerce.date().optional(),
});

export const timeLogIdParam = z.object({ id: z.coerce.number().int().positive() });

export const timeLogPatchBody = z.object({
  kind: z.enum(["in", "out"]).optional(),
  scannedAt: z.coerce.date().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const presenceSignalBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["in", "out"]),
    occurredAt: z.coerce.date(),
    notes: z.string().max(1000).nullable().optional(),
  }),
  z.object({
    kind: z.literal("activity"),
    activityId: z.number().int().positive(),
    occurredAt: z.coerce.date(),
    notes: z.string().max(1000).nullable().optional(),
  }),
]);

export const presenceActivityPatchBody = z.object({
  activityId: z.number().int().positive().optional(),
  occurredAt: z.coerce.date().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const scannableActivitiesQuery = z.object({
  category: z.enum(["meal", "activity"]).optional(),
});

/** H24/H54 */
export const hoursExportQuery = z.object({
  format: z.enum(["reduced", "full"]).default("reduced"),
  minHours: z.coerce.number().min(0).optional(),
  userIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((id) => Number(id.trim())) : undefined)),
});

export const userHoursExportQuery = z.object({
  format: z.enum(["reduced", "full"]).default("full"),
});

export const logisticsPeopleQuery = z.object({
  q: z.string().trim().max(200).optional(),
  ...optionalPageQuery,
});

export const presenceListQuery = z.object(optionalPageQuery);

export const scanLogQuery = z.object({
  staffId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const staffScanCountsSchema = z.object({
  accreditationCount: z.number().int(),
  presenceCount: z.number().int(),
  activityCount: z.number().int(),
});

const scanHourBucketSchema = z.object({
  hour: z.string(),
  count: z.number().int(),
});

const myStaffScanStatsSchema = staffScanCountsSchema.extend({
  totalCount: z.number().int(),
  uniquePeopleCount: z.number().int(),
  lastScanAt: z.string().nullable(),
  firstScanAt: z.string().nullable(),
  hourly: z.array(scanHourBucketSchema),
  busiestHour: scanHourBucketSchema.nullable(),
  nightScans: z.number().int(),
  rank: z.number().int().nullable(),
  staffCount: z.number().int(),
});

export const scanLogResponse = z.object({
  items: z.array(
    z.object({
      id: z.number().int(),
      source: z.enum(["accreditation", "door", "activity"]),
      occurredAt: z.string(),
      detail: z.string().nullable(),
      subjectUserId: z.number().int(),
      subjectName: z.string(),
      subjectSurname: z.string(),
      badgeId: z.string().nullable(),
      method: z.enum(["manual", "qr", "nfc"]).nullable(),
      activityId: z.number().int().nullable(),
      activityName: z.string().nullable(),
      activityCategory: z.string().nullable(),
      doorKind: z.enum(["in", "out"]).nullable(),
      doorLocation: z.string().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  total: z.number().int(),
});

export const staffScanStatsResponse = myStaffScanStatsSchema;

export const staffScanRankingResponse = z.object({
  items: z.array(
    staffScanCountsSchema.extend({
      staffId: z.number().int(),
      name: z.string(),
      surname: z.string(),
      total: z.number().int(),
    }),
  ),
});

export const scannerRoleStatsResponse = z.object({
  byRole: z.array(
    z.object({
      // H8: the highest-visible role name, not a fixed bucket.
      role: z.string(),
      /** The scanner's "staff" filter key. */
      hasCapabilities: z.boolean(),
      eligible: z.number().int(),
      accredited: z.number().int(),
      inside: z.number().int(),
    }),
  ),
});

const scannerPersonCard = z.object({
  userId: z.number().int().positive(),
  email: z.string().email(),
  // H8: the highest-visible role name, not a fixed bucket.
  role: z.string().nullable(),
  // H8: role names have no fixed admin/staff spelling, so this drives the scanner's grouping.
  hasCapabilities: z.boolean(),
  isEnterpriseJudge: z.boolean(),
  eventAccess: z.boolean(),
  ticketToken: z.string().nullable(),
  badgeId: z.string().nullable(),
  revokedBadgeIds: z.array(z.string()),
  name: z.string().nullable(),
  surname: z.string().nullable(),
  photoUrl: z.string().nullable(),
  dni: z.string().nullable(),
  accepted: z.boolean(),
  confirmed: z.boolean(),
  intolerances: z.array(
    z.object({ id: z.number().int().positive(), label: z.record(z.string(), z.string()) }),
  ),
  foodIntoleranceNotes: z.string().nullable(),
  notes: z.string().nullable(),
  lastPresenceKind: z.enum(["in", "out"]).nullable(),
  lastPresenceAt: z.string().datetime().nullable(),
});

export const languageSchema = z.enum(["es", "gl", "en"]);

export const scannerSnapshotResponse = z.object({
  generatedAt: z.string().datetime(),
  revokedBadgeIds: z.array(z.string()),
  revokedTicketTokens: z.array(z.string()),
  people: z.array(scannerPersonCard),
  activities: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      category: z.string(),
      requiresScan: z.boolean(),
      startsAt: z.string().datetime().nullable(),
      // H50
      primaryLanguage: languageSchema,
      nameI18n: z.partialRecord(languageSchema, z.string()),
      descriptionI18n: z.partialRecord(languageSchema, z.string().nullable()),
    }),
  ),
  activityStates: z.array(
    z.object({
      userId: z.number().int().positive(),
      activityId: z.number().int().positive(),
      count: z.number().int().nonnegative(),
    }),
  ),
});

export const activityScanBody = z
  .object({
    badgeId: z.string().min(1).optional(),
    ticketToken: z.string().min(1).optional(),
    /** H54 */
    expectedUserId: z.number().int().positive().optional(),
    allowRepeat: z.boolean().default(false),
    /** No default: it would change the idempotency hash of scans sent by installed apps. */
    takenOffline: z.boolean().optional(),
    scannedAt: z.coerce.date().optional(),
    deviceId: z.string().min(1).max(100).optional(),
    clientScanId: z.string().min(1).max(100).optional(),
  })
  .refine((body) => (body.badgeId != null) !== (body.ticketToken != null), {
    message: "Provide either badgeId or ticketToken",
  })
  .refine((body) => (body.deviceId == null) === (body.clientScanId == null), {
    message: "Provide deviceId and clientScanId together",
  });

export const mealScanBatchBody = z.object({
  deviceId: z.string().min(1),
  scans: z
    .array(
      z.object({
        clientScanId: z.string().min(1),
        badgeId: z.string().min(1),
        allowRepeat: z.boolean().default(false),
        scannedAt: z.coerce.date().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export const walletPurposeParam = z.object({ purpose: z.enum(["ticket", "badge"]) });

export const ticketResponse = z.object({
  userId: z.number().int(),
  ticketToken: z.string().nullable(),
  badgeId: z.string().nullable(),
  applePassTypeIdentifier: z.string(),
  applePassSerialNumbers: z.object({
    ticket: z.string().nullable(),
    badge: z.string().nullable(),
  }),
  acceptedSpots: z.array(
    z.object({
      responseId: z.number().int(),
      applicationName: z.string(),
      grantedRoleName: z.string().nullable(),
      expiresAt: z.string().nullable(),
    }),
  ),
});

/** #369 */
export const walletAccessQuery = z.object({ token: z.string().min(1) });

export const applePassParams = z.object({
  passTypeIdentifier: z.string().min(1),
  serialNumber: z.string().min(1),
});

export const appleDeviceParams = applePassParams.extend({
  deviceLibraryIdentifier: z.string().min(1),
});

export const appleRegistrationsQuery = z.object({
  passesUpdatedSince: z.string().optional(),
});

export const appleRegistrationBody = z.object({
  pushToken: z.string().min(1),
});

export const appleLogBody = z.object({
  logs: z.array(z.string()).default([]),
});

export const scheduleIdParam = z.object({ id: z.coerce.number().int().positive() });

/** H59: empty means everyone; role ids are checked on write. */
export const scheduleAudience = z.union([
  z.string().regex(/^role:[1-9][0-9]{0,8}$/),
  // Installed apps still send these; `toRoleAudiences` stores them as roles.
  z.enum(LEGACY_SCHEDULE_AUDIENCES),
]);

export const scheduleSpeakerSchema = z.object({
  userId: z.number().int(),
  name: z.string(),
  firstName: z.string(),
  surname: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  enterprises: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

/** Hidden companies are left out for anyone but staff. */
export const scheduleEnterpriseSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  logoUrl: z.string().nullable(),
});

export const publicActivitySchema = z.object({
  requiresScan: z.boolean(),
  activityId: z.number().int().nullable(),
  id: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  type: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  publishAt: z.string().nullable(),
  audiences: z.array(z.string()),
  contactNote: z.string().nullable().optional(),
  owners: z
    .array(
      z.object({
        id: z.number().int(),
        userId: z.number().int().nullable(),
        name: z.string().nullable(),
        surname: z.string().nullable(),
        freeTextName: z.string().nullable(),
      }),
    )
    .optional(),
  notes: z.string().nullable().optional(),
  visibility: z.enum(["shown", "hidden"]).optional(),
  sponsorSlot: z.boolean().optional(),
  sponsorReference: z.boolean().optional(),
  claimedBy: z.object({ id: z.number(), name: z.string() }).nullable().optional(),
  sponsorActivityId: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe("H68: company activity placed in this item. Staff feed only."),
  speakers: z.array(scheduleSpeakerSchema),
  guestSpeakers: z.array(z.string()),
  enterprises: z.array(scheduleEnterpriseSchema),
  primaryLanguage: languageSchema,
  titleI18n: z.partialRecord(languageSchema, z.string()),
  descriptionI18n: z.partialRecord(languageSchema, z.string().nullable()),
});

export const scheduleBody = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(4000).nullable().optional(),
  location: z.string().max(300).nullable().optional(),
  // H26, H48, H51: declare new categories only in the shared registry.
  type: z
    .enum(ACTIVITY_KINDS)
    .nullable()
    .optional()
    .describe("Schedule category. One of the shared activity kinds."),
  requiresScan: z.boolean().optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  visibility: z.enum(["shown", "hidden"]).default("hidden"),
  publishAt: z.coerce.date().nullable().optional(),
  audiences: z.array(scheduleAudience).max(40).default([]),
  contactNote: z.string().max(300).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  titleLanguage: languageSchema
    .optional()
    .describe(
      "Language `title`/`description` are written in. Defaults to the editor's account language; " +
        "send it when only a single, different language was filled in (H50).",
    ),
  liveActivityAudience: z
    .boolean()
    .optional()
    .describe(
      "Opt-in (#966): the item's audience gets an attendee Live Activity (countdown from " +
        "the event's Live Activity lead time before the start, then 'now, ends in'). Defaults to false.",
    ),
  speakerUserIds: z
    .array(z.number().int().positive())
    .max(50)
    .optional()
    .describe(
      "Speakers (user ids), in display order. Replaces the whole list; omitted keeps it on edit.",
    ),
  enterpriseIds: z
    .array(z.number().int().positive())
    .max(50)
    .optional()
    .describe(
      "Companies linked to the item, with or without a speaker. Replaces the whole list; omitted keeps it on edit.",
    ),
  guestSpeakers: z
    .array(z.string().trim().min(1).max(120))
    .max(20)
    .optional()
    .describe("Speakers without an account, by name (H69). Replaces the whole list."),
  sponsorSlot: z.boolean().optional().describe("Lets a company claim this item (H68)."),
  sponsorReference: z
    .boolean()
    .optional()
    .describe(
      "Shows the item in the companies' slot agenda as context, such as a meal; it cannot also be a slot (H68).",
    ),
  rsvp: z
    .object({
      enabled: z.boolean(),
      kinds: z.array(z.enum(ATTENDANCE_KINDS)).max(ATTENDANCE_KINDS.length).default([]),
      roleIds: z.array(z.number().int().positive()).max(100).default([]),
    })
    .optional()
    .describe(
      "Create the activity already asking attendance to these roles (or legacy kinds). Only asked-to-someone " +
        "activities appear in the logistics attendance overview.",
    ),
});

/**
 * `.partial()` keeps `.default(...)`, so these two are re-declared without defaults: otherwise
 * any unrelated PATCH would hide the item and strip its audiences (H59).
 */
export const schedulePatchBody = scheduleBody
  .omit({ visibility: true, audiences: true, rsvp: true })
  .partial()
  .extend({
    visibility: z.enum(["shown", "hidden"]).optional(),
    audiences: z.array(scheduleAudience).max(40).optional(),
  });

/** H50 */
export const scheduleTranslateBody = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(4000).nullable().optional(),
  targetLanguages: z.array(languageSchema).min(1),
});

/** H50 */
export const scheduleTranslationsBody = z.object({
  translations: z.partialRecord(
    languageSchema,
    z.object({
      title: z.string().min(1).max(300).optional(),
      description: z.string().max(4000).nullable().optional(),
    }),
  ),
});

export const scheduleVisibilityBody = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
  visibility: z.enum(["shown", "hidden"]),
});

/** H59 */
export const scheduleBulkPublishAtBody = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
  publishAt: z.coerce.date().nullable(),
});

/** H59 */
export const scheduleOwnerBody = z
  .object({
    userId: z.coerce.number().int().positive().optional(),
    freeTextName: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => (v.userId !== undefined) !== (v.freeTextName !== undefined), {
    message: "Provide exactly one of userId or freeTextName",
  });
export const scheduleOwnerParams = z.object({
  id: z.coerce.number().int().positive(),
  ownerId: z.coerce.number().int().positive(),
});

export const scheduleOwnerCandidatesQuery = z.object({
  q: z.string().trim().min(2),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// #933
export const mealPlanSummariesQuery = z.object({
  activityId: z.coerce.number().int().positive().optional(),
});

export const mealPlanActivityParam = z.object({
  activityId: z.coerce.number().int().positive(),
});

export const mealPlanExportQuery = z.object({ language: languageSchema.default("es") });

export const mealPlanSummariesResponse = z.object({
  meals: z.array(
    z.object({
      activityId: z.number(),
      name: z.string(),
      nameI18n: z.record(z.string(), z.string()),
      startsAt: z.string(),
      attending: z.number(),
      notAttending: z.number(),
      unsure: z.number(),
      unanswered: z.number(),
      intolerances: z.array(
        z.object({ id: z.number(), label: z.record(z.string(), z.string()), n: z.number() }),
      ),
      withNotes: z.number(),
    }),
  ),
});

/** Staff edits show within a minute. */
export const PUBLIC_CATALOG_CACHE = "public, max-age=60, stale-while-revalidate=300";
