import { SCORING_MODES } from "@hackos/shared/judging-scores";
import { questionnaireSchema } from "@hackos/shared/questions";
import { TV_CONNECTIONS_MODE } from "@hackos/shared/tv-connections";
import { z } from "zod";
import { placeSchema } from "../../lib/i18n-text.js";
import { optionalPageQuery } from "../../lib/pagination.js";
import { idParam, positiveInt } from "../../lib/schemas.js";

export const roomIdParam = idParam("roomId");
export const repoIdParam = idParam("repoId");
export const challengeIdParam = idParam("challengeId");
export const entryIdParam = idParam("entryId");
const roomTexts = {
  name: z
    .string()
    .min(1)
    .optional()
    .describe("One text for every language. Changing it drops the translations of the old name."),
  nameI18n: placeSchema(300)
    .refine((name) => Object.values(name).some((text) => text.trim() !== ""), {
      message: "A room needs a name in at least one language",
    })
    .optional()
    .describe("Name per language, with precedence over `name` (H29, H50)."),
  location: z
    .string()
    .nullish()
    .describe("One text for every language. Changing it drops the translations of the old place."),
  locationI18n: placeSchema(300)
    .nullish()
    .describe("Location per language, with precedence over `location` (H29, H50)."),
};

const roomEnterprise = positiveInt
  .nullable()
  .optional()
  .describe("The enterprise the room belongs to, or null for none. Left out, it stays (H46).");

export const createRoomBody = z
  .object({
    ...roomTexts,
    enterpriseId: roomEnterprise,
  })
  .refine((room) => room.name !== undefined || room.nameI18n !== undefined, {
    message: "A room needs a name",
    path: ["name"],
  });

export const updateRoomBody = z.object({
  ...roomTexts,
  enterpriseId: roomEnterprise,
});

export const assignRoomEnterpriseBody = z.object({
  enterpriseId: positiveInt,
});

// H46
export const queueGroupIdParam = z.object({
  queueGroupId: positiveInt,
});
export const enterpriseQueueGroupParam = z.object({
  id: positiveInt,
  queueGroupId: positiveInt,
});
export const previewMergeBody = z.object({
  challengeIds: z.array(positiveInt).min(1),
});
export const mergeQueueGroupsBody = z.object({
  challengeIds: z.array(positiveInt).min(2),
  displayName: z.string().min(1).max(120),
});
/** H46. Not coerced: a null must never become 0, which stops the calls. */
const waitingCapacity = z.number().int().min(0);

/** H32: what a queue applies per team. */
export const presentationSeconds = z.number().int().min(30).max(7200);
export const preparationSeconds = z.number().int().min(0).max(1800);

export const updateQueueGroupBody = z
  .object({
    displayName: z.string().min(1).max(120).optional(),
    criteria: questionnaireSchema.optional(),
    scoring: z.enum(SCORING_MODES).optional(),
    maxInWaitingArea: waitingCapacity.optional(),
  })
  .refine(
    (body) =>
      body.displayName !== undefined ||
      body.criteria !== undefined ||
      body.scoring !== undefined ||
      body.maxInWaitingArea !== undefined,
    {
      message: "Nothing to update",
    },
  );
/** The whole set, not a delta. */
export const queueGroupRoomsBody = z.object({
  roomIds: z.array(positiveInt),
});

export const roomQueueStateBody = z.object({
  /** null: the queue's value. */
  maxInWaitingArea: waitingCapacity.nullable(),
});

export const queueSettingsBody = z.object({
  /** H30. Not coerced: a null must never become 0, which turns the rest off. */
  handoffBufferMinutes: z.number().int().min(0).max(60).optional(),
  scheduleStartAt: z.coerce.date().optional().nullable(),
  scheduleEndAt: z.coerce.date().optional().nullable(),
  /** H20: null, from the creation of the project. */
  wishOpensAt: z.coerce.date().optional().nullable(),
  preCallNotificationEtaMinutes: z.coerce.number().int().min(0).max(240).optional(),
  // H34, #203
  calledTooLongThresholdMinutes: z.coerce.number().int().min(1).max(240).optional(),
});

export const enqueueChallengeBody = z.object({
  repoIds: z.array(positiveInt).optional(),
});

export const callNextBody = z.object({ force: z.boolean().optional() });
export const reasonBody = z.object({ reason: z.string().optional() });
export const requiredReasonBody = z.object({ reason: z.string().min(1) });
export const requeueBody = z.object({
  position: z.enum(["top", "bottom"]),
  reason: z.string().optional(),
});
/** 1-based, clamped. */
export const moveToPositionBody = z.object({
  position: z.coerce.number().int().min(1),
  reason: z.string().optional(),
});

export const manualCallBody = z.object({
  targetStatus: z.enum(["called", "in_room"]),
  roomId: positiveInt,
  reason: z.string().optional(),
  /** H30: absent from clients of a release without the warning, which could not confirm it. */
  restConfirmed: z.boolean().optional(),
});

// H44: validated against the panel definition in saveEvaluation. Null clears an answer.
const answerValue = z.union([z.number(), z.boolean(), z.string(), z.array(z.string()), z.null()]);

export const reviewPatchBody = z.object({
  scores: z.record(z.string(), answerValue).optional(),
  notes: z.string().optional(),
  privateNotes: z.string().optional(),
});

/** H46 */
export const reviewCorrectionBody = z.object({
  scores: z.record(z.string(), answerValue).optional(),
  notes: z.string().optional(),
  sheetId: positiveInt.optional(),
});

export const sessionJoinBody = z.object({ roomId: positiveInt.optional() });

export const searchQuery = z.object({ q: z.string().min(1) });

export const REVIEW_SORT_KEYS = ["challenge", "room", "project", "status", "nota"] as const;
export type ReviewSortKey = (typeof REVIEW_SORT_KEYS)[number];

const REVIEW_SORT_TERM = `(?:${REVIEW_SORT_KEYS.join("|")}):(?:asc|desc)`;
const REVIEW_SORT_PATTERN = new RegExp(`^${REVIEW_SORT_TERM}(?:,${REVIEW_SORT_TERM}){0,4}$`);

/** Sponsor scoping happens server-side. */
export const reviewsQuery = z.object({
  challengeId: positiveInt.optional(),
  roomId: positiveInt.optional(),
  queueGroupId: positiveInt.optional(),
  judgeId: positiveInt.optional(),
  status: z.enum(["draft", "submitted", "none"]).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  sort: z.string().regex(REVIEW_SORT_PATTERN).optional(),
});

export const reviewsPageQuery = reviewsQuery.extend(optionalPageQuery);

/** H46 */
export const reviewMessageBody = z.object({
  message: z.string().min(1).max(1000),
});

/** H42 */
const tvModeName = z.enum([
  "rooms",
  "schedule",
  "sponsors",
  "wifi",
  "live",
  "github",
  TV_CONNECTIONS_MODE,
]);

export const tvModeBody = z
  .object({
    mode: tvModeName,
    payload: z.unknown().optional(),
  })
  .strict();

/** Server-side second lock for the destructive reset. */
export const judgingDataResetBody = z
  .object({
    confirmationPhrase: z.literal("WIPE_Q_DATA"),
    acknowledgeIrreversible: z.literal(true),
  })
  .strict();

/** H42: null clears the override. */
export const tvConfigBody = z
  .object({
    language: z.enum(["es", "gl", "en"]).nullable(),
  })
  .strict();

export const redrawBody = z.object({ drawId: z.number().int().positive().nullable() });

const seconds = z.object({ presentationSeconds, preparationSeconds });
const queueOrNone = positiveInt.nullable();

/** One change for each room or queue. */
const changesOf = <T extends z.ZodRawShape>(shape: T, key: keyof T & string) =>
  z
    .array(z.object(shape))
    .max(500)
    .refine(
      (changes) =>
        new Set(changes.map((change) => (change as Record<string, unknown>)[key])).size ===
        changes.length,
      { message: "Each one can only change once" },
    );

/** `PlanChanges`: what the organiser saw and what to write. */
export const applyPlanBody = z.object({
  rooms: changesOf({ roomId: positiveInt, from: queueOrNone, to: queueOrNone }, "roomId"),
  newRooms: z
    .array(z.object({ name: z.string().trim().min(1).max(120), queueId: queueOrNone }))
    .max(100),
  doorPlaces: changesOf(
    { queueId: positiveInt, from: waitingCapacity, to: waitingCapacity },
    "queueId",
  ),
  times: changesOf({ queueId: positiveInt, from: seconds, to: seconds }, "queueId"),
});
