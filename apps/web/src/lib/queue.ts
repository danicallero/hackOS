// H29-H40: shapes mirror apps/api/src/modules/queue/{reads,types}.ts.
import type { JudgingPlannerData, PlanChanges } from "@hackos/shared/judging-plan";
import type { ScoringMode } from "@hackos/shared/judging-scores";
import type { LocalizedRoom } from "@hackos/shared/localized-text";
import type { I18nText, Question } from "@hackos/shared/questions";
import type { ReviewDetail as SharedReviewDetail } from "@hackos/shared/review-detail";
import type { TranslatedText } from "@/lib/challenges";
import { api } from "./api";
import type { EnterpriseSummary } from "./types";

/** queue_entries.status */
export type QueueStatus =
  | "waiting"
  | "called"
  | "in_room"
  | "presenting"
  | "completed"
  | "disqualified";

export interface QueueEntry {
  id: number;
  challenge_id: number;
  repo_id: number;
  assigned_room_id: number | null;
  status: QueueStatus | string;
  position: number | null;
  /** @deprecated Always 0: nothing writes it, and the call order ignores it (H29). Do not use it. */
  call_count: number;
  called_at: string | null;
  room_entered_at?: string | null;
  presentation_started_at: string | null;
  presentation_paused_at?: string | null;
  presentation_paused_seconds?: number;
  presentation_total_seconds?: number | null;
  completed_at: string | null;
  precalled_at: string | null;
  /** Only on room queue projections. */
  eta_minutes?: number | null;
  /** H30: only on waiting entries of the queue reads. */
  rest_ends_at?: string | null;
  created_at: string;
  updated_at: string;
  repo_name?: string;
  repo_description?: string | null;
  repo_github_url?: string | null;
  repo_demo_url?: string | null;
  repo_members?: Array<{
    userId: number | null;
    email: string;
    name: string | null;
    surname: string | null;
    /** Authenticated route (H29). */
    image?: string | null;
  }>;
}

export interface Room extends LocalizedRoom {
  id: number;
  location: string | null;
  status: string;
  /** Omitted by room-scoped reads. */
  enterprise_id?: number | null;
  enterprise_name?: string | null;
  queue_name?: string | null;
  created_at: string;
  updated_at: string;
}

interface RoomQueueState {
  room_id: number;
  is_paused: boolean;
  max_in_waiting_area: number;
  updated_at: string;
}

export interface QueueSettings {
  id: number;
  handoff_buffer_minutes: number;
  schedule_start_at: string | null;
  schedule_end_at: string | null;
  /** H20: from when teams choose when to present; null, from the creation of the project. */
  wish_opens_at: string | null;
  pre_call_notification_eta_minutes: number;
  called_too_long_threshold_minutes: number;
}

/** H41 */
export interface RoomView {
  room: Room;
  state: RoomQueueState | null;
  /** Named by the queue group, so a merged queue shows its shared name; one judging form for all (H46). */
  challenge: {
    id: number;
    title: string;
    /** The public TV projection leaves a hidden company out (H45). */
    enterprise_name: string | null;
    queue_group_id: number;
    /** The public TV projection omits both. */
    challenge_count?: number;
    judging_panel_criteria?: Question[] | null;
    scoring?: ScoringMode;
  } | null;
  /** H36: who scores for the room, where one judge does. */
  scorer?: { id: number; name: string; surname: string } | null;
  /** H41: only on the public TV projection. */
  idle?: boolean;
  host?: { enterprise_name: string | null; challenges: string[] } | null;
  active: QueueEntry | null;
  called: QueueEntry[];
  next: QueueEntry[];
  /** Whether it has called a team since its queue was last cleared. */
  has_called: boolean;
  /** The first number after the called teams of the queue. The public TV projection omits it. */
  firstWaitingPosition?: number;
  crossRoomSkips: CrossRoomSkip[];
  /** H36, H37: only on the judging desk's read of one room. */
  evaluated?: EvaluatedEntry[];
}

/** A team that finished presenting; this judge may still have to finish its evaluation. */
export interface EvaluatedEntry extends QueueEntry {
  review_status: "draft" | "submitted" | null;
  /** Of the sheet this judge fills in. */
  scores?: Record<string, unknown> | null;
}

/** H30 occupancy or H38 eligibility. */
type CrossRoomSkip =
  | {
      entryId: number;
      position: number | null;
      reason: "busy_member";
      blockingRoomId: number;
      blockingRoomName: string;
      blockingRoomNameI18n?: I18nText | null;
      blockingTeamName: string;
      blockingStatus: string;
      positionPreserved: true;
    }
  | {
      entryId: number;
      position: number | null;
      reason: "ineligible";
      positionPreserved: true;
    };

// H40
export interface ChallengeProgress {
  challengeId: number;
  waiting: number;
  called: number;
  inProgress: number;
  evaluated: number;
  disqualified: number;
  other: number;
  byStatus: Record<string, number>;
  /** Across all rooms judging this challenge; null until a team completes. */
  avgEvaluationMinutes: number | null;
}

// H39
export interface RoomPace {
  estimatedCycleMinutes?: number;
  /** H32, H39: as set, never measured or shortened. */
  configuredPreparationSeconds: number;
  configuredPresentationSeconds: number;
  judgingClosesAt?: string | null;
  estimatedFinishAt?: string | null;
  exceedsJudgingClose?: boolean;
  roomId: number;
  desiredMinutesPerTeam: number;
  roomCount: number;
  pendingCount: number;
  remainingMinutes: number | null;
  requiredMinutes: number;
  insufficientTime: boolean;
  suggestedMinutesPerTeam: number | null;
  autoAdjusted: boolean;
  effectiveMinutesPerTeam: number;
  /** H34, #203 */
  calledTooLongThresholdMinutes: number;
}

// H46: a queue with several challenges is shared: one line, one call per team, one judging form.
export interface QueueGroup {
  id: number;
  enterpriseId: number;
  enterpriseName: string;
  enterpriseLogoUrl: string | null;
  enterpriseLogoNegativeUrl: string | null;
  displayName: string;
  /** H46: teams waiting at the door of each room without a value of its own. */
  maxInWaitingArea: number;
  /** H39: what the queue applies: its shortest presentation and its longest preparation. */
  presentationSeconds: number;
  preparationSeconds: number;
  challenges: Array<{
    id: number;
    title: string;
    presentationSeconds: number;
    preparationSeconds: number;
  }>;
  rooms: Array<LocalizedRoom & { id: number; maxInWaitingArea: number | null }>;
  criteria: Question[] | null;
  /** Null while the challenge of the queue decides. */
  scoring: ScoringMode | null;
  /** A team in two of its challenges counts once. */
  teams: number;
  /** H40: the judging desk's figures; the total keeps withdrawn and disqualified teams. */
  evaluatedTeams: number;
  totalTeams: number;
  shared: boolean;
  /** From the first evaluation on, merging, splitting and editing the merged form are refused. */
  evaluationStarted: boolean;
}

export interface AssignableRoom extends LocalizedRoom {
  id: number;
  queueGroupId: number | null;
}

/** A team queued for several challenges of a shared queue appears once, at its best position. */
export interface QueueGroupQueue {
  group: {
    id: number;
    display_name: string;
    enterprise_id: number;
    enterprise_name: string;
  };
  challenges: Array<{ id: number; title: string }>;
  /** The first number after the called teams, which enter first. */
  firstWaitingPosition: number;
  entries: Array<{
    id: number;
    repo_id: number;
    repo_name: string;
    challenge_id: number;
    /** Never an individual challenge title. */
    queue_name: string;
    status: QueueStatus;
    position: number | null;
    called_at: string | null;
    rest_ends_at?: string | null;
    assigned_room_id: number | null;
    room_name: string | null;
    room_name_i18n?: I18nText | null;
    queued_challenge_ids: number[];
    has_review: boolean;
    review_status: "draft" | "submitted" | null;
  }>;
}

export const getQueueGroupQueue = (queueGroupId: number) =>
  api.get<QueueGroupQueue>(`/api/queue/groups/${queueGroupId}/queue`);

export interface MergedPanelPreview {
  questions: Question[];
  duplicatesDropped: number;
  renamedKeys: Array<{ from: string; to: string }>;
  scoring: ScoringMode;
}

export const previewQueueGroupMerge = (enterpriseId: number, challengeIds: number[]) =>
  api.post<MergedPanelPreview>(`/api/enterprises/${enterpriseId}/queue-groups/preview-merge`, {
    challengeIds,
  });

export const mergeQueueGroups = (
  enterpriseId: number,
  body: { challengeIds: number[]; displayName: string },
) => api.post<QueueGroup>(`/api/enterprises/${enterpriseId}/queue-groups/merge`, body);

export const splitQueueGroup = (enterpriseId: number, queueGroupId: number) =>
  api.post<{ groups: QueueGroup[] }>(
    `/api/enterprises/${enterpriseId}/queue-groups/${queueGroupId}/split`,
    {},
  );

export const updateQueueGroup = (
  queueGroupId: number,
  body: {
    displayName?: string;
    criteria?: Question[];
    scoring?: ScoringMode;
    maxInWaitingArea?: number;
  },
) => api.patch<QueueGroup>(`/api/queue/groups/${queueGroupId}`, body);

export const getAssignableRooms = (enterpriseId: number) =>
  api
    .get<{ rooms: AssignableRoom[] }>(`/api/enterprises/${enterpriseId}/assignable-rooms`)
    .then((response) => response.rooms);

export const setQueueGroupRooms = (queueGroupId: number, roomIds: number[]) =>
  api.put<QueueGroup>(`/api/queue/groups/${queueGroupId}/rooms`, { roomIds });

/** H30: a called team that goes back to the queue leaves one number free behind it. */
export const minMovePosition = (entry: { status: string }, firstWaitingPosition = 1) =>
  Math.max(1, firstWaitingPosition - (entry.status === "called" ? 1 : 0));

export const moveQueueEntry = (entryId: number, position: number) =>
  api.post(`/api/queue/entries/${entryId}/move-to`, { position });

export const getRoomView = (roomId: number, signal?: AbortSignal) =>
  api.get<RoomView>(`/api/queue/rooms/${roomId}/view`, { signal });
/** H41: what the public screens show. Rooms judging has not reached come as `idle`. */
export const getAllRoomViews = () => api.get<RoomView[]>("/api/tv/rooms", { credentials: "omit" });
/** H29: every room of the event, for whoever operates the queues. */
export const getOperatorRoomViews = () => api.get<RoomView[]>("/api/queue/rooms/views");
export const getChallengeProgress = (challengeId: number, signal?: AbortSignal) =>
  api.get<ChallengeProgress>(`/api/queue/challenges/${challengeId}/progress`, { signal });
export const getRoomPace = (roomId: number, signal?: AbortSignal, challengeId?: number | null) =>
  api.get<RoomPace>(
    `/api/queue/rooms/${roomId}/pace${challengeId ? `?challengeId=${challengeId}` : ""}`,
    { signal },
  );
// H40
export interface RepoChallenge {
  entry_id: number;
  repo_id: number;
  id: number;
  title: string;
  queue_group_id: number | null;
  queue_name: string | null;
  status: QueueStatus | string;
  position: number | null;
  called_at: string | null;
  eta_minutes: number | null;
  /** H30 */
  rest_ends_at?: string | null;
  room_id: number | null;
  room_name: string | null;
  room_name_i18n?: I18nText | null;
  judging_rooms: Array<LocalizedRoom & { id: number }>;
  /** #931, H30 */
  busy_room_id: number | null;
  busy_room_name: string | null;
  busy_room_name_i18n?: I18nText | null;
  busy_status: "called" | "in_room" | "presenting" | null;
  /** H38 */
  eligible: boolean;
}

const queueStatusPriority: Record<string, number> = {
  presenting: 0,
  in_room: 1,
  called: 2,
  waiting: 3,
  completed: 4,
  disqualified: 5,
};

// #931/H30: mirrors the API guards. A called or active room blocks calls into other rooms;
// only an evaluation blocks moving the team.
export function membershipBusyState(
  entry: Pick<RepoChallenge, "busy_status" | "busy_room_id">,
  roomId?: number,
) {
  const evaluating = entry.busy_status === "in_room" || entry.busy_status === "presenting";
  return {
    blocksCall: entry.busy_status != null && entry.busy_room_id !== roomId,
    blocksMove: evaluating,
    evaluating,
  };
}

/** `null` when Manual add is not offered (H38, H30, #931). */
export function manualCallRoomIds(
  entry: Pick<
    RepoChallenge,
    "eligible" | "status" | "judging_rooms" | "busy_status" | "busy_room_id"
  >,
): Set<number> | null {
  if (!entry.eligible || entry.status !== "waiting" || entry.judging_rooms.length === 0) {
    return null;
  }
  return new Set(
    entry.judging_rooms
      .filter((room) => !membershipBusyState(entry, room.id).blocksCall)
      .map((room) => room.id),
  );
}

export function collapseRepoQueueMemberships(entries: RepoChallenge[]): RepoChallenge[] {
  const byQueue = new Map<string, RepoChallenge>();
  for (const entry of entries) {
    const key = `queue:${entry.queue_group_id ?? entry.id}`;
    const current = byQueue.get(key);
    if (!current) {
      byQueue.set(key, entry);
      continue;
    }
    const currentPriority = queueStatusPriority[current.status] ?? 99;
    const entryPriority = queueStatusPriority[entry.status] ?? 99;
    if (
      entryPriority < currentPriority ||
      (entryPriority === currentPriority &&
        (entry.position ?? Number.MAX_SAFE_INTEGER) < (current.position ?? Number.MAX_SAFE_INTEGER))
    ) {
      byQueue.set(key, entry);
    }
  }
  return [...byQueue.values()].sort(
    (a, b) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
      (a.queue_name ?? a.title).localeCompare(b.queue_name ?? b.title),
  );
}

export const getRepoChallenges = (repoId: number) =>
  api.get<RepoChallenge[]>(`/api/queue/repos/${repoId}/challenges`);
export const listRooms = () => api.get<Room[]>("/api/queue/rooms");
export const getQueueSettings = () => api.get<QueueSettings>("/api/queue/settings");

// H29, H35
// Without a caller key `apiFetch` mints an intent-stable one for every mutation (#995).
const idem = (key?: string) => (key ? { headers: { "Idempotency-Key": key } } : undefined);

/** H46: null returns the room to its queue's value. */
export const setRoomWaitingQuota = (roomId: number, maxInWaitingArea: number | null) =>
  api.patch(`/api/queue/rooms/${roomId}/state`, { maxInWaitingArea });

/** H35: the answer names the rooms that changed. */
export const switchAllRooms = (action: "pause" | "resume", idempotencyKey: string) =>
  api.post<{ roomIds: number[] }>(`/api/queue/rooms/${action}-all`, {}, idem(idempotencyKey));

export const pauseRoom = (roomId: number, idempotencyKey?: string) =>
  api.post(`/api/queue/rooms/${roomId}/pause`, {}, idem(idempotencyKey));
export const resumeRoom = (roomId: number, idempotencyKey?: string) =>
  api.post(`/api/queue/rooms/${roomId}/resume`, {}, idem(idempotencyKey));
export interface RoomTexts {
  nameI18n: I18nText;
  locationI18n: I18nText;
}
/** H46: saved together with the texts; left out, the company stays. */
type RoomBody = RoomTexts & { enterpriseId?: number | null };

export const createRoom = (body: RoomBody, idempotencyKey?: string) =>
  api.post<Room>("/api/queue/rooms", { ...body }, idem(idempotencyKey));
export const updateRoom = (roomId: number, body: Partial<RoomBody>) =>
  api.patch<Room>(`/api/queue/rooms/${roomId}`, body);
export const deleteRoom = (roomId: number) => api.delete(`/api/queue/rooms/${roomId}`);
export const updateQueueSettings = (body: {
  handoffBufferMinutes?: number;
  scheduleStartAt?: string | null;
  scheduleEndAt?: string | null;
  wishOpensAt?: string | null;
  preCallNotificationEtaMinutes?: number;
  calledTooLongThresholdMinutes?: number;
}) => api.patch<QueueSettings>("/api/queue/settings", body);
export const listQueueGroups = () =>
  api.get<{ groups: QueueGroup[] }>("/api/queue/groups").then((r) => r.groups);
/** H46 */
export const listEnterprises = () =>
  api.get<{ enterprises: EnterpriseSummary[] }>("/api/enterprises").then((r) => r.enterprises);
interface QueueGenerationResult {
  challenges: Array<{
    challengeId: number;
    inserted: number;
    revived: number;
    alreadyQueued: number;
  }>;
  inserted: number;
  revived: number;
  alreadyQueued: number;
}

export const generateAllQueues = () =>
  api.post<QueueGenerationResult>("/api/queue/challenges/enqueue-all", {});

/** H29: how the last draw of the places went. */
export interface QueueDraw {
  id: number;
  teams: number;
  wishes: { asked: number; met: number };
  tightTeams: number;
  longWaitTeams: number;
  /** The rooms or the times have changed since; the figures already count the new ones. */
  outdated: boolean;
}

export const getQueueDraw = () =>
  api.get<{ canRedraw: boolean; draw: QueueDraw | null }>("/api/queue/draw");

/** `drawId` is the draw on screen, so a newer one is never thrown away unseen. */
export const redrawQueues = (drawId: number) =>
  api.post<QueueGenerationResult>("/api/queue/draw/redo", { drawId });

/** H29, H39: what a judging plan starts from. */
export const getJudgingPlanner = () => api.get<JudgingPlannerData>("/api/queue/planner");
export const applyJudgingPlan = (changes: PlanChanges) =>
  api.post<{ createdRooms: { id: number; name: string }[] }>("/api/queue/planner/apply", {
    ...changes,
  });

export const generateQueue = (queueGroupId: number) =>
  api.post<QueueGenerationResult>(`/api/queue/groups/${queueGroupId}/generate`, {});

export const clearQueue = (queueGroupId: number) =>
  api.delete<{ cleared: number }>(`/api/queue/groups/${queueGroupId}/entries`);

// H30-H34: pass a fresh Idempotency-Key to dedupe double-clicks and retries.
type EntryAction =
  | "notify-enter"
  | "remind-waiting"
  | "bring-in"
  | "pause-timer"
  | "resume-timer"
  | "start"
  | "complete"
  | "send-back"
  | "re-enter"
  | "requeue"
  | "no-show"
  | "skip"
  | "move-top"
  | "cancel"
  | "disqualify"
  | "manual-call";
export const entryAction = <T = unknown>(
  entryId: number,
  action: EntryAction,
  body?: Record<string, unknown>,
  idempotencyKey?: string,
) => api.post<T>(`/api/queue/entries/${entryId}/${action}`, body, idem(idempotencyKey));
export const moveQueueEntryToPosition = (
  entryId: number,
  position: number,
  reason?: string,
  idempotencyKey?: string,
) =>
  api.post(
    `/api/queue/entries/${entryId}/move-to`,
    { position, ...(reason ? { reason } : {}) },
    idem(idempotencyKey),
  );
// H36-H37
export interface PeerEvaluation {
  /** Null once the account is gone. */
  judge_id: number | null;
  name: string | null;
  surname: string | null;
  complete: boolean;
  /** Null until both this judge and the reader have finished. */
  answers: { scores: Record<string, unknown>; notes: string | null; total: number | null } | null;
}

/** H36: the evaluation as this judge may see it. */
export interface AttemptReview {
  attempt_id: number;
  scoring: ScoringMode;
  scorer: { id: number; name: string; surname: string } | null;
  editable: boolean;
  sheet_id: number | null;
  scores: Record<string, unknown>;
  notes: string | null;
  /** `submitted` is a complete one. */
  status: "draft" | "submitted";
  total: number | null;
  created_at: string | null;
  updated_at: string | null;
  /** Null unless one judge scores for the room. */
  private_notes: string | null;
  peers: PeerEvaluation[];
}

export interface JudgingSession {
  id: number;
  judge_id: number;
  queue_entry_id: number;
  room_id: number | null;
  started_at: string;
  ended_at: string | null;
  name?: string;
  surname?: string;
  /** Null without a photo this reader may see. */
  photoUrl: string | null;
}

export interface QueueSearchResult extends QueueEntry {
  has_review: boolean;
  review_status: string | null;
  blocked_by_room_id: number | null;
  blocked_by_room_name: string | null;
  blocked_by_room_name_i18n?: I18nText | null;
  blocked_by_team_name: string | null;
  blocked_by_status: string | null;
}

export const getReview = (entryId: number) =>
  api.get<AttemptReview>(`/api/queue/entries/${entryId}/review`);
export const saveReview = (entryId: number, body: Record<string, unknown>) =>
  api.patch<AttemptReview>(`/api/queue/entries/${entryId}/review`, body);
export const openSession = (entryId: number, roomId?: number) =>
  api.post<Omit<JudgingSession, "photoUrl">>(`/api/queue/entries/${entryId}/session`, { roomId });
export const closeSession = (entryId: number) =>
  api.delete(`/api/queue/entries/${entryId}/session`);
export const getSessions = (entryId: number) =>
  api.get<JudgingSession[]>(`/api/queue/entries/${entryId}/sessions`);
export const takeOverScoring = (roomId: number) =>
  api.post<{ roomId: number; scorerId: number }>(`/api/queue/rooms/${roomId}/scorer`, {});
export const searchTeams = (challengeId: number, q: string) =>
  api.get<QueueSearchResult[]>(`/api/queue/challenges/${challengeId}/search`, { query: { q } });

// H46
export type ReviewDetail = SharedReviewDetail<TranslatedText>;

export const getReviewDetail = (entryId: number) =>
  api.get<ReviewDetail>(`/api/queue/reviews/${entryId}`, { cache: "no-store" });
export const saveReviewFromOverview = (entryId: number, body: Record<string, unknown>) =>
  api.patch<AttemptReview>(`/api/queue/reviews/${entryId}`, body);
export const messageReviewTeam = (entryId: number, message: string) =>
  api.post<{ recipients: number }>(`/api/queue/reviews/${entryId}/message`, { message });

/** Opened directly as credentialed downloads (H40). */
export const exportUrls = (challengeId: number) => ({
  queue: `/api/queue/challenges/${challengeId}/export/queue.csv`,
  evaluations: `/api/queue/challenges/${challengeId}/export/evaluations.csv`,
});
