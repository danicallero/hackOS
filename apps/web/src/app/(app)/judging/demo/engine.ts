/**
 * The judging simulation (H29-H39): one room and its queue, held in memory.
 * Transitions mirror `apps/api/src/modules/queue` (`transitions.ts`,
 * `operations.ts`, `pump.ts`, `ordering.ts`, `judging.ts`); a rule that changes
 * there changes here. Pure TypeScript: no network, storage or React.
 */

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { type Question, validateAnswers } from "@hackos/shared/questions";
import type { TrackTimingValues } from "@/components/projects/track-timing";
import { ApiError } from "@/lib/api";
import type {
  AttemptReviewVersion,
  ChallengeProgress,
  getReview,
  JudgingSession,
  QueueEntry,
  QueueSearchResult,
  ReviewFieldLease,
  Room,
  RoomPace,
  RoomView,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";

export const DEMO_ROOM_ID = 1;
export const DEMO_CHALLENGE_ID = 1;
export const DEMO_OTHER_CHALLENGE_ID = 2;
export const DEMO_QUEUE_GROUP_ID = 1;
/** Same default as `room_queue_state.max_in_waiting_area`. */
const MAX_IN_WAITING_AREA = 2;
const LEASE_SECONDS = 30;
const CALLED_TOO_LONG_MINUTES = 15;
const JUDGING_WINDOW_MINUTES = 120;
/** The API leaves the slot these free to the pump's next pass. */
const REFILLED_BY_TICK = new Set(["skip", "cancel", "disqualify"]);

type AttemptReview = Awaited<ReturnType<typeof getReview>>;
type EntryStatus =
  | "waiting"
  | "called"
  | "in_room"
  | "presenting"
  | "completed"
  | "cancelled"
  | "disqualified";

/** A team the simulation starts with, in queue order. */
export interface DemoTeam {
  repoId: number;
  name: string;
  members: NonNullable<QueueEntry["repo_members"]>;
  /** Failed calls it already carries (H34). */
  callCount?: number;
  /** Minutes during which a member is being judged in another room (H30). */
  busyMinutes?: number;
  /** Already judged when the simulation starts. */
  evaluated?: { minutesAgo: number; scores: Record<string, unknown>; notes: string };
}

export interface JudgingDemoContent {
  roomName: string;
  otherRoomName: string;
  challengeTitle: string;
  enterpriseName: string;
  panel: Question[];
  teams: DemoTeam[];
}

export interface DemoJudge {
  id: number;
  name: string | null;
  surname: string | null;
}

export type JudgingDemoAction =
  | "call"
  | "notify-enter"
  | "remind-waiting"
  | "bring-in"
  | "start"
  | "pause-timer"
  | "resume-timer"
  | "complete"
  | "send-back"
  | "requeue"
  | "re-enter"
  | "no-show"
  | "skip"
  | "move-top"
  | "move-to"
  | "cancel"
  | "disqualify"
  | "manual-call"
  | "pause-room"
  | "resume-room"
  | "review-saved"
  | "review-submitted"
  | "timing";

export interface JudgingDemoEvent {
  action: JudgingDemoAction;
  entryId: number | null;
}

/** What a guided tour needs to know; the same object until something changes. */
export interface JudgingDemoSnapshot {
  paused: boolean;
  activeId: number | null;
  activeStatus: "in_room" | "presenting" | null;
  timerPaused: boolean;
  /** Entry ids, longest at the door first. */
  calledIds: number[];
  /** Entry ids in queue order. */
  waitingIds: number[];
  completedIds: number[];
  /** Entries whose evaluation is submitted. */
  submittedIds: number[];
  /** The person has finished a team: submitted its evaluation or ended its presentation. */
  finishedOne: boolean;
}

interface DemoEntry extends QueueEntry {
  status: EntryStatus;
  /** Epoch ms until which a member is judged elsewhere; null when free. */
  busyUntil: number | null;
}

interface DemoReview {
  review: AttemptReview;
  versions: AttemptReviewVersion[];
}

function conflict(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError(409, "conflict", message, details);
}

export class JudgingDemoEngine {
  readonly teams: ReadonlyMap<number, DemoTeam>;
  private entries: DemoEntry[] = [];
  private reviews = new Map<number, DemoReview>();
  private sessions = new Map<number, JudgingSession>();
  private leases = new Map<string, ReviewFieldLease>();
  private paused = false;
  private waitingQuota = MAX_IN_WAITING_AREA;
  private targetSeconds = 6 * 60;
  private preparationSeconds = 2 * 60;
  private readonly startedAt: number;
  private readonly closesAt: number;
  private sequence = 0;
  private listeners = new Set<(event: JudgingDemoEvent) => void>();
  private snapshot: JudgingDemoSnapshot | null = null;
  private finishedOne = false;

  constructor(
    private readonly content: JudgingDemoContent,
    private readonly judge: DemoJudge,
    private readonly now: () => number = Date.now,
  ) {
    this.startedAt = now();
    this.closesAt = this.startedAt + JUDGING_WINDOW_MINUTES * 60_000;
    this.teams = new Map(content.teams.map((team) => [team.repoId, team]));
    this.seed();
  }

  // ── observation ──────────────────────────────────────────────────────────

  /** Called after every change with the action that caused it. */
  subscribe = (listener: (event: JudgingDemoEvent) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): JudgingDemoSnapshot => {
    if (this.snapshot) return this.snapshot;
    const active = this.active();
    this.snapshot = {
      paused: this.paused,
      activeId: active?.id ?? null,
      activeStatus: (active?.status as "in_room" | "presenting" | undefined) ?? null,
      timerPaused: Boolean(active?.presentation_paused_at),
      calledIds: this.called().map((entry) => entry.id),
      waitingIds: this.waiting().map((entry) => entry.id),
      completedIds: this.withStatus("completed").map((entry) => entry.id),
      submittedIds: [...this.reviews.values()]
        .filter(({ review }) => review.status === "submitted")
        .map(({ review }) => review.attempt_id),
      finishedOne: this.finishedOne,
    };
    return this.snapshot;
  };

  /** The pump's periodic pass: fills a slot once a busy team is free again. */
  tick(): void {
    this.topUp();
  }

  // ── reads ────────────────────────────────────────────────────────────────

  listRooms(): Room[] {
    return [this.room()];
  }

  roomView(): RoomView {
    const slot = this.minutesPerSlot();
    return {
      room: this.room(),
      state: {
        room_id: DEMO_ROOM_ID,
        is_paused: this.paused,
        max_in_waiting_area: this.waitingQuota,
        started_at: this.iso(this.startedAt),
        updated_at: this.iso(),
      },
      challenge: {
        id: DEMO_CHALLENGE_ID,
        title: this.content.challengeTitle,
        enterprise_name: this.content.enterpriseName,
        queue_group_id: DEMO_QUEUE_GROUP_ID,
        challenge_count: 1,
        judging_panel_criteria: this.content.panel,
      },
      active: this.publicEntry(this.active()),
      called: this.called().map((entry) => ({ ...this.publicEntry(entry), position: null })),
      next: this.waiting().map((entry, index) => ({
        ...this.publicEntry(entry),
        position: index + 1,
        eta_minutes: Math.round((index + 1) * slot),
      })),
      crossRoomSkips: this.waiting()
        .filter((entry) => this.isBusy(entry))
        .map((entry) => ({
          entryId: entry.id,
          position: this.waiting().indexOf(entry) + 1,
          reason: "busy_member" as const,
          blockingRoomId: DEMO_ROOM_ID + 1,
          blockingRoomName: this.content.otherRoomName,
          blockingTeamName: entry.repo_name ?? "",
          blockingStatus: "presenting",
          positionPreserved: true as const,
        })),
    };
  }

  progress(): ChallengeProgress {
    const byStatus: Record<string, number> = {};
    for (const entry of this.entries) byStatus[entry.status] = (byStatus[entry.status] ?? 0) + 1;
    const durations = this.presentedMinutes();
    return {
      challengeId: DEMO_CHALLENGE_ID,
      waiting: byStatus.waiting ?? 0,
      called: byStatus.called ?? 0,
      inProgress: (byStatus.in_room ?? 0) + (byStatus.presenting ?? 0),
      evaluated: byStatus.completed ?? 0,
      disqualified: byStatus.disqualified ?? 0,
      other: byStatus.cancelled ?? 0,
      byStatus,
      avgEvaluationMinutes: durations.length
        ? durations.reduce((total, minutes) => total + minutes, 0) / durations.length
        : null,
    };
  }

  /** H39: same arithmetic as the API's `roomPace`, for one room. */
  pace(startingEntryId?: number): RoomPace {
    const now = this.now();
    const target = this.targetSeconds / 60;
    const preparation = this.preparationSeconds / 60;
    const cycle = target + preparation;
    const pending = this.waiting().length + this.called().length;
    const active = this.active();
    let activeWork = 0;
    if (active && active.id === startingEntryId) activeWork = target;
    else if (active?.status === "presenting")
      activeWork = Math.max(0, target - this.presentedSeconds(active) / 60);
    else if (active) {
      const entered = active.room_entered_at ?? active.called_at;
      const elapsed = entered ? (now - Date.parse(entered)) / 60_000 : 0;
      activeWork = target + Math.max(0, preparation - elapsed);
    }
    const remainingMinutes = Math.max(0, (this.closesAt - now) / 60_000);
    const requiredMinutes = pending * cycle + activeWork;
    const insufficientTime = requiredMinutes > remainingMinutes;
    const suggestedMinutesPerTeam =
      pending > 0 ? Math.max(0, (remainingMinutes - activeWork) / pending - preparation) : null;
    const autoAdjusted = insufficientTime && suggestedMinutesPerTeam !== null;
    const pace = {
      roomId: DEMO_ROOM_ID,
      desiredMinutesPerTeam: target,
      configuredPreparationSeconds: this.preparationSeconds,
      configuredPresentationSeconds: this.targetSeconds,
      estimatedCycleMinutes: cycle,
      judgingClosesAt: this.iso(this.closesAt),
      estimatedFinishAt: pending > 0 || active ? this.iso(now + requiredMinutes * 60_000) : null,
      exceedsJudgingClose: insufficientTime,
      roomCount: 1,
      pendingCount: pending,
      remainingMinutes,
      requiredMinutes,
      insufficientTime,
      suggestedMinutesPerTeam,
      autoAdjusted,
      effectiveMinutesPerTeam: autoAdjusted
        ? Math.min(target, suggestedMinutesPerTeam ?? target)
        : target,
      calledTooLongThresholdMinutes: CALLED_TOO_LONG_MINUTES,
    };
    return pace;
  }

  search(query: string): QueueSearchResult[] {
    const term = normalizeSearchText(query);
    return [...this.entries]
      .sort(byPosition)
      .filter((entry) => normalizeSearchText(entry.repo_name ?? "").includes(term))
      .map((entry) => {
        const review = this.reviews.get(entry.id)?.review;
        const busy = this.isBusy(entry);
        return {
          ...this.publicEntry(entry),
          has_review: review !== undefined,
          review_status: review?.status ?? null,
          blocked_by_room_id: busy ? DEMO_ROOM_ID + 1 : null,
          blocked_by_room_name: busy ? this.content.otherRoomName : null,
          blocked_by_team_name: busy ? (entry.repo_name ?? null) : null,
          blocked_by_status: busy ? "presenting" : null,
        };
      });
  }

  /** The entry a project holds in the simulated queue. */
  entryOfRepo(repoId: number): QueueEntry | null {
    return this.publicEntry(this.entries.find((entry) => entry.repo_id === repoId) ?? null);
  }

  // ── room (H35) ───────────────────────────────────────────────────────────

  setWaitingQuota(quota: number): void {
    this.waitingQuota = quota;
    this.topUp();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      // Teams at the door go back on top, the longest wait first (H35).
      const released = this.called();
      const order = this.activeOrder().filter((entry) => !released.includes(entry));
      for (const entry of released) this.release(entry);
      this.renumber([...released, ...order]);
    }
    this.emit(paused ? "pause-room" : "resume-room", null);
    this.topUp();
  }

  timing(): TrackTimingValues {
    const durations = this.presentedMinutes();
    const average = durations.length
      ? durations.reduce((total, minutes) => total + minutes, 0) / durations.length
      : null;
    return {
      targetSeconds: this.targetSeconds,
      preparationSeconds: this.preparationSeconds,
      target_minutes: String(this.targetSeconds / 60),
      estimated_cycle_minutes: String((this.targetSeconds + this.preparationSeconds) / 60),
      sample_count: String(durations.length),
      observed_presentation_minutes: average === null ? null : String(average),
      observed_preparation_minutes: null,
    };
  }

  setTiming(timing: { targetSeconds: number; preparationSeconds: number }): void {
    this.targetSeconds = timing.targetSeconds;
    this.preparationSeconds = timing.preparationSeconds;
    this.emit("timing", null);
  }

  // ── entries (H29-H34, H37) ───────────────────────────────────────────────

  /** Same actions and bodies as `POST /api/queue/entries/:id/:action`. */
  entryAction(entryId: number, action: string, body: Record<string, unknown> = {}): QueueEntry {
    const entry = this.entry(entryId);
    switch (action) {
      case "notify-enter":
      case "remind-waiting":
        this.assertFrom(entry, ["called"], action);
        break;
      case "bring-in":
        this.assertFrom(entry, ["called"], action);
        this.assertRoomFree();
        entry.status = "in_room";
        entry.room_entered_at = this.iso();
        break;
      case "start": {
        this.assertFrom(entry, ["in_room"], action);
        const total = Math.round(this.pace(entry.id).effectiveMinutesPerTeam * 60);
        entry.status = "presenting";
        entry.presentation_started_at = this.iso();
        entry.presentation_paused_at = null;
        entry.presentation_paused_seconds = 0;
        entry.presentation_total_seconds = total;
        break;
      }
      case "pause-timer":
        this.assertFrom(entry, ["presenting"], action);
        if (entry.presentation_paused_at) throw conflict("Presentation timer is already paused");
        entry.presentation_paused_at = this.iso();
        break;
      case "resume-timer":
        this.assertFrom(entry, ["presenting"], action);
        if (!entry.presentation_paused_at) throw conflict("Presentation timer is already running");
        this.closePresentationPause(entry);
        break;
      case "complete":
        this.assertFrom(entry, ["presenting"], action);
        this.complete(entry);
        break;
      case "send-back":
        this.assertFrom(entry, ["in_room", "presenting"], action);
        this.place(entry, "top");
        this.resetClock(entry);
        entry.status = "called";
        entry.called_at = this.iso();
        break;
      case "requeue":
        this.assertFrom(entry, ["called"], action);
        if (body.position === "top") this.placeAtWaitingRank(entry, 2);
        else this.place(entry, "bottom");
        this.release(entry);
        break;
      case "re-enter":
        this.assertFrom(entry, ["completed", "cancelled", "disqualified"], action);
        this.place(entry, body.position === "top" ? "top" : "bottom");
        this.release(entry);
        entry.completed_at = null;
        break;
      case "no-show":
        this.assertFrom(entry, ["called", "in_room"], action);
        this.place(entry, "bottom");
        this.release(entry);
        entry.call_count += 1;
        break;
      case "skip":
        this.assertFrom(entry, ["waiting", "called"], action);
        this.assertFree(entry);
        this.place(entry, "bottom");
        this.release(entry);
        break;
      case "move-top":
        this.assertFrom(entry, ["waiting", "called"], action);
        this.assertFree(entry);
        if (entry.status === "called") this.placeAtWaitingRank(entry, 2);
        else this.place(entry, "top");
        this.release(entry);
        break;
      case "cancel":
        this.assertFrom(entry, ["waiting", "called"], action);
        entry.status = "cancelled";
        break;
      case "disqualify":
        this.assertFrom(entry, ["waiting", "called", "in_room", "presenting"], action);
        entry.status = "disqualified";
        break;
      case "manual-call":
        this.manualCall(entry, body.targetStatus === "in_room" ? "in_room" : "called");
        break;
      default:
        throw new ApiError(400, "bad_request", `Unknown queue action "${action}"`);
    }
    entry.updated_at = this.iso();
    this.emit(action as JudgingDemoAction, entry.id);
    if (!REFILLED_BY_TICK.has(action)) this.topUp();
    return this.publicEntry(entry);
  }

  moveTo(entryId: number, rank: number): QueueEntry {
    const entry = this.entry(entryId);
    this.assertFrom(entry, ["waiting", "called"], "move-to");
    this.assertFree(entry);
    this.placeAtWaitingRank(entry, rank);
    this.release(entry);
    this.emit("move-to", entry.id);
    this.topUp();
    return this.publicEntry(entry);
  }

  // ── evaluation (H36-H37) ─────────────────────────────────────────────────

  review(entryId: number): AttemptReview {
    this.entry(entryId);
    const stored = this.reviews.get(entryId)?.review;
    return stored
      ? { ...stored, scores: { ...stored.scores } }
      : { attempt_id: entryId, scores: {}, notes: null, status: "draft" };
  }

  reviewVersions(entryId: number): AttemptReviewVersion[] {
    return [...(this.reviews.get(entryId)?.versions ?? [])];
  }

  /** Submitting a team that is in the room also ends its presentation (H37). */
  saveReview(entryId: number, patch: Record<string, unknown>): AttemptReview {
    const entry = this.entry(entryId);
    const { panel } = this.content;
    const scores = (patch.scores ?? {}) as Record<string, unknown>;
    const submit = patch.submit === true;
    const invalid = validateAnswers(panel, scores, { requireAll: false });
    if (invalid.length)
      throw new ApiError(400, "bad_request", "Invalid answers", { errors: invalid });

    const current = this.review(entryId);
    const changed: Record<string, [unknown, unknown]> = {};
    for (const [key, value] of Object.entries(scores)) {
      if (JSON.stringify(current.scores[key]) !== JSON.stringify(value))
        changed[`scores.${key}`] = [current.scores[key] ?? null, value];
    }
    const merged = { ...current.scores, ...scores };
    const notes = typeof patch.notes === "string" ? patch.notes : current.notes;
    if (notes !== current.notes) changed.notes = [current.notes, notes];
    const submitting = submit && current.status !== "submitted";
    if (submitting) changed.status = [current.status, "submitted"];
    if (submit) {
      const missing = validateAnswers(panel, merged, { requireAll: true });
      if (missing.length)
        throw new ApiError(400, "bad_request", "Cannot submit", { errors: missing });
    }
    if (Object.keys(changed).length === 0) return current;

    const at = this.iso();
    const review: AttemptReview = {
      attempt_id: entryId,
      scores: merged,
      notes,
      status: submitting ? "submitted" : current.status,
      created_at: current.created_at ?? at,
      updated_at: at,
    };
    this.sequence += 1;
    const pick = (side: 0 | 1) =>
      Object.fromEntries(Object.entries(changed).map(([field, pair]) => [field, pair[side]]));
    this.reviews.set(entryId, {
      review,
      versions: [
        ...this.reviewVersions(entryId),
        {
          id: this.sequence,
          attempt_id: entryId,
          author_id: this.judge.id,
          changed_fields: Object.keys(changed),
          previous: pick(0),
          new: pick(1),
          created_at: at,
          name: this.judge.name,
          surname: this.judge.surname,
        },
      ],
    });
    if (submitting && (entry.status === "in_room" || entry.status === "presenting"))
      this.complete(entry);
    this.emit(submitting ? "review-submitted" : "review-saved", entryId);
    this.topUp();
    return this.review(entryId);
  }

  openSession(entryId: number): JudgingSession {
    const existing = this.sessions.get(entryId);
    if (existing) return existing;
    this.sequence += 1;
    const session: JudgingSession = {
      id: this.sequence,
      judge_id: this.judge.id,
      queue_entry_id: entryId,
      room_id: DEMO_ROOM_ID,
      started_at: this.iso(),
      ended_at: null,
      name: this.judge.name ?? undefined,
      surname: this.judge.surname ?? undefined,
    };
    this.sessions.set(entryId, session);
    return session;
  }

  closeSession(entryId: number): void {
    this.sessions.delete(entryId);
  }

  activeSessions(entryId: number): JudgingSession[] {
    const session = this.sessions.get(entryId);
    return session ? [session] : [];
  }

  reviewLeases(entryId: number): ReviewFieldLease[] {
    const prefix = `${entryId}:`;
    return [...this.leases]
      .filter(([key, lease]) => key.startsWith(prefix) && Date.parse(lease.expiresAt) > this.now())
      .map(([, lease]) => lease);
  }

  acquireLease(entryId: number, field: string): ReviewFieldLease {
    const lease: ReviewFieldLease = {
      field,
      judgeId: this.judge.id,
      name: this.judge.name,
      surname: this.judge.surname,
      expiresAt: this.iso(this.now() + LEASE_SECONDS * 1000),
    };
    this.leases.set(`${entryId}:${field}`, lease);
    return lease;
  }

  releaseLease(entryId: number, field: string): void {
    this.leases.delete(`${entryId}:${field}`);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private seed(): void {
    const at = this.iso();
    let position = 0;
    this.entries = this.content.teams.map((team, index): DemoEntry => {
      const evaluated = team.evaluated;
      const completedAt = evaluated ? this.startedAt - evaluated.minutesAgo * 60_000 : null;
      const presentedMs = (this.targetSeconds - 45) * 1000;
      if (!evaluated) position += 1;
      return {
        id: index + 1,
        challenge_id: DEMO_CHALLENGE_ID,
        repo_id: team.repoId,
        assigned_room_id: evaluated ? DEMO_ROOM_ID : null,
        status: evaluated ? "completed" : "waiting",
        position: evaluated ? null : position,
        priority: 0,
        call_count: team.callCount ?? 0,
        called_at: null,
        room_entered_at: null,
        presentation_started_at: completedAt ? this.iso(completedAt - presentedMs) : null,
        presentation_paused_at: null,
        presentation_paused_seconds: 0,
        presentation_total_seconds: evaluated ? this.targetSeconds : null,
        completed_at: completedAt ? this.iso(completedAt) : null,
        precalled_at: null,
        created_at: at,
        updated_at: at,
        repo_name: team.name,
        repo_members: team.members,
        busyUntil: team.busyMinutes ? this.startedAt + team.busyMinutes * 60_000 : null,
      };
    });
    for (const entry of this.entries) {
      const evaluated = this.teams.get(entry.repo_id)?.evaluated;
      if (!evaluated) continue;
      this.reviews.set(entry.id, {
        review: {
          attempt_id: entry.id,
          scores: { ...evaluated.scores },
          notes: evaluated.notes,
          status: "submitted",
          created_at: entry.completed_at ?? at,
          updated_at: entry.completed_at ?? at,
        },
        versions: [],
      });
    }
    this.topUp();
  }

  private iso(ms = this.now()): string {
    return new Date(ms).toISOString();
  }

  private room(): Room {
    const at = this.iso(this.startedAt);
    return {
      id: DEMO_ROOM_ID,
      name: this.content.roomName,
      location: null,
      status: this.paused ? "paused" : "active",
      queue_name: this.content.challengeTitle,
      created_at: at,
      updated_at: at,
    };
  }

  private entry(id: number): DemoEntry {
    const entry = this.entries.find((candidate) => candidate.id === id);
    if (!entry) throw new ApiError(404, "not_found", "Queue entry not found", { entryId: id });
    return entry;
  }

  private publicEntry(entry: DemoEntry): QueueEntry;
  private publicEntry(entry: DemoEntry | null): QueueEntry | null;
  private publicEntry(entry: DemoEntry | null): QueueEntry | null {
    if (!entry) return null;
    const { busyUntil: _busyUntil, ...rest } = entry;
    return rest;
  }

  private withStatus(...statuses: EntryStatus[]): DemoEntry[] {
    return this.entries.filter((entry) => statuses.includes(entry.status));
  }

  private active(): DemoEntry | null {
    return this.withStatus("in_room", "presenting")[0] ?? null;
  }

  private called(): DemoEntry[] {
    return this.withStatus("called").sort(
      (a, b) => Date.parse(a.called_at ?? "") - Date.parse(b.called_at ?? "") || a.id - b.id,
    );
  }

  private waiting(): DemoEntry[] {
    return this.withStatus("waiting").sort(byPosition);
  }

  private isBusy(entry: DemoEntry): boolean {
    return entry.busyUntil !== null && entry.busyUntil > this.now();
  }

  private assertFrom(entry: DemoEntry, allowed: EntryStatus[], action: string): void {
    if (allowed.includes(entry.status)) return;
    throw conflict(`Cannot ${action} from status "${entry.status}"`, {
      status: entry.status,
      allowed,
    });
  }

  private assertFree(entry: DemoEntry): void {
    if (this.isBusy(entry))
      throw conflict("Team has a member busy in another room", {
        code: ERROR_REASONS.TEAM_MEMBER_BUSY,
      });
  }

  private assertRoomFree(): void {
    if (this.active()) throw conflict("Room already has an active team", { roomId: DEMO_ROOM_ID });
  }

  private minutesPerSlot(): number {
    return (this.targetSeconds + this.preparationSeconds) / 60;
  }

  private presentedSeconds(entry: DemoEntry): number {
    if (!entry.presentation_started_at) return 0;
    const end = entry.presentation_paused_at
      ? Date.parse(entry.presentation_paused_at)
      : this.now();
    return Math.max(
      0,
      (end - Date.parse(entry.presentation_started_at)) / 1000 -
        (entry.presentation_paused_seconds ?? 0),
    );
  }

  private presentedMinutes(): number[] {
    return this.withStatus("completed").flatMap((entry) =>
      entry.completed_at && entry.presentation_started_at
        ? [(Date.parse(entry.completed_at) - Date.parse(entry.presentation_started_at)) / 60_000]
        : [],
    );
  }

  private closePresentationPause(entry: DemoEntry): void {
    if (entry.presentation_paused_at)
      entry.presentation_paused_seconds =
        (entry.presentation_paused_seconds ?? 0) +
        Math.max(0, (this.now() - Date.parse(entry.presentation_paused_at)) / 1000);
    entry.presentation_paused_at = null;
  }

  private complete(entry: DemoEntry): void {
    this.closePresentationPause(entry);
    entry.status = "completed";
    entry.completed_at = this.iso();
  }

  private resetClock(entry: DemoEntry): void {
    entry.room_entered_at = null;
    entry.presentation_started_at = null;
    entry.presentation_paused_at = null;
    entry.presentation_paused_seconds = 0;
    entry.presentation_total_seconds = null;
  }

  /** Back to the queue: no room, no call, no clock. */
  private release(entry: DemoEntry): void {
    this.resetClock(entry);
    entry.status = "waiting";
    entry.assigned_room_id = null;
    entry.called_at = null;
  }

  private manualCall(entry: DemoEntry, target: "called" | "in_room"): void {
    if (entry.status === target) throw conflict(`Entry is already ${target}`);
    this.assertFrom(
      entry,
      target === "called" ? ["waiting"] : ["waiting", "called"],
      "manual-call",
    );
    this.assertFree(entry);
    if (target === "in_room") this.assertRoomFree();
    entry.status = target;
    entry.assigned_room_id = DEMO_ROOM_ID;
    entry.called_at ??= this.iso();
  }

  /** H29/H30: fill the waiting room from the queue, skipping busy teams in place. */
  private topUp(): void {
    while (!this.paused && this.withStatus("called").length < this.waitingQuota) {
      const next = this.waiting()
        .sort((a, b) => b.priority - a.priority || a.call_count - b.call_count || byPosition(a, b))
        .find((entry) => !this.isBusy(entry));
      if (!next) return;
      next.status = "called";
      next.assigned_room_id = DEMO_ROOM_ID;
      next.called_at = this.iso();
      this.emit("call", next.id);
    }
  }

  // Positions are a dense 1..N over waiting and called entries (`ordering.ts`).

  private activeOrder(): DemoEntry[] {
    return this.withStatus("waiting", "called").sort(byPosition);
  }

  private renumber(order: DemoEntry[]): void {
    order.forEach((entry, index) => {
      entry.position = index + 1;
    });
  }

  private place(entry: DemoEntry, where: "top" | "bottom"): void {
    const rest = this.activeOrder().filter((other) => other !== entry);
    this.renumber(where === "top" ? [entry, ...rest] : [...rest, entry]);
  }

  private placeAtWaitingRank(entry: DemoEntry, rank: number): void {
    const rest = this.activeOrder().filter((other) => other !== entry);
    const target = Math.max(1, Math.trunc(rank));
    const waiting = rest.filter((other) => other.status === "waiting");
    const before = waiting[target - 1];
    rest.splice(before ? rest.indexOf(before) : rest.length, 0, entry);
    this.renumber(rest);
  }

  private emit(action: JudgingDemoAction, entryId: number | null): void {
    const event = { action, entryId };
    if (action === "review-submitted" || action === "complete") this.finishedOne = true;
    this.snapshot = null;
    for (const listener of [...this.listeners]) listener(event);
  }
}

function byPosition(a: DemoEntry, b: DemoEntry): number {
  return (
    (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.id - b.id
  );
}
