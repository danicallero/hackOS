import { questionnaireSchema } from "@hackos/shared/questions";
import { TV_CONNECTIONS_MODE } from "@hackos/shared/tv-connections";
import { z } from "zod";
import { optionalPageQuery } from "../../lib/pagination.js";
import { idParam, positiveInt } from "../../lib/schemas.js";

export const roomIdParam = idParam("roomId");
export const repoIdParam = idParam("repoId");
export const challengeIdParam = idParam("challengeId");
export const entryIdParam = idParam("entryId");
export const createRoomBody = z.object({
  name: z.string().min(1),
  location: z.string().nullish(),
});

export const updateRoomBody = z.object({
  name: z.string().min(1).optional(),
  location: z.string().nullish(),
  status: z.enum(["active", "paused"]).optional(),
});

export const assignRoomEnterpriseBody = z.object({
  enterpriseId: positiveInt,
});

// ── shared judging queues (H46) ──────────────────────────────────────────────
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
export const updateQueueGroupBody = z
  .object({
    displayName: z.string().min(1).max(120).optional(),
    criteria: questionnaireSchema.optional(),
    maxInWaitingArea: z.coerce.number().int().min(1).nullable().optional(),
  })
  .refine(
    (body) =>
      body.displayName !== undefined ||
      body.criteria !== undefined ||
      body.maxInWaitingArea !== undefined,
    {
      message: "Nothing to update",
    },
  );
/** Exactly which rooms serve a queue — the whole set, not a delta. */
export const queueGroupRoomsBody = z.object({
  roomIds: z.array(positiveInt),
});

export const roomQueueStateBody = z.object({
  maxInWaitingArea: z.coerce.number().int().min(1).optional(),
});

export const queueSettingsBody = z.object({
  handoffBufferMinutes: z.coerce.number().int().min(0).optional(),
  scheduleStartAt: z.coerce.date().optional().nullable(),
  scheduleEndAt: z.coerce.date().optional().nullable(),
  preCallNotificationEtaMinutes: z.coerce.number().int().min(0).max(240).optional(),
  requeuePromptDefault: z.enum(["top", "bottom", "ask"]).optional(),
  // H34/#203: configurable called-too-long warning threshold, replacing the
  // frontend's temporary max(10 min, 2x desired minutes/team) fallback.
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
/** Move a team to an explicit place in its queue (1-based, clamped). */
export const moveToPositionBody = z.object({
  position: z.coerce.number().int().min(1),
  reason: z.string().optional(),
});

export const manualCallBody = z.object({
  targetStatus: z.enum(["called", "in_room"]),
  roomId: positiveInt,
  reason: z.string().optional(),
});

// Answers are typed per the challenge's judging panel (H44): a scale is a
// number, a boolean is a boolean, choices are a string / string[], text is a
// string. Validated against the panel definition in upsertAttemptReview.
const answerValue = z.union([z.number(), z.boolean(), z.string(), z.array(z.string())]);

export const reviewPatchBody = z.object({
  scores: z.record(z.string(), answerValue).optional(),
  notes: z.string().optional(),
  submit: z.boolean().optional(),
  releaseLeases: z.boolean().optional(),
});

export const sessionJoinBody = z.object({ roomId: positiveInt.optional() });

export const reviewLeaseBody = z.object({
  field: z.string().min(1).max(256),
});

export const searchQuery = z.object({ q: z.string().min(1) });

export const REVIEW_SORT_KEYS = ["challenge", "room", "project", "status", "nota"] as const;
export type ReviewSortKey = (typeof REVIEW_SORT_KEYS)[number];

const REVIEW_SORT_TERM = `(?:${REVIEW_SORT_KEYS.join("|")}):(?:asc|desc)`;
const REVIEW_SORT_PATTERN = new RegExp(`^${REVIEW_SORT_TERM}(?:,${REVIEW_SORT_TERM}){0,4}$`);

/** GET /api/queue/reviews(.csv) filters — sponsor-scoping happens server-side. */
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

/** POST /api/queue/reviews/:entryId/message — free-text call-back to a team (H46). */
export const reviewMessageBody = z.object({
  message: z.string().min(1).max(1000),
});

/** Every view a screen can show (H42). "live" combines countdown + schedule + sponsors + Wi-Fi. */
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

/** Server-side second lock for the super-admin destructive Q reset. */
export const judgingDataResetBody = z
  .object({
    confirmationPhrase: z.literal("WIPE_Q_DATA"),
    acknowledgeIrreversible: z.literal(true),
  })
  .strict();

/** The venue TV's fixed display language (H42) — null clears the override. */
export const tvConfigBody = z
  .object({
    language: z.enum(["es", "gl", "en"]).nullable(),
  })
  .strict();
