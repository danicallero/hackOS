/**
 * H29-H39. Transitions mirror `apps/api/src/modules/queue`; a rule that changes there
 * changes here. No network, storage or React.
 */

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { sheetComplete, weightedTotal } from "@hackos/shared/judging-scores";
import { type Question, validateAnswers } from "@hackos/shared/questions";
import { callEstimates, type EstimateQueue, paceFigures } from "@hackos/shared/queue-estimate";
import { ApiError } from "@/lib/api";
import type {
  AttemptReview,
  ChallengeProgress,
  EvaluatedEntry,
  JudgingSession,
  QueueEntry,
  QueueSearchResult,
  Room,
  RoomPace,
  RoomView,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";

export const DEMO_ROOM_ID = 1;
export const DEMO_CHALLENGE_ID = 1;
export const DEMO_OTHER_CHALLENGE_ID = 2;
export const DEMO_QUEUE_GROUP_ID = 1;
/** Same default as `queue_groups.max_in_waiting_area`. */
const MAX_IN_WAITING_AREA = 2;
const CALLED_TOO_LONG_MINUTES = 15;
const JUDGING_WINDOW_MINUTES = 120;
/** The API leaves the slot these free to the pump's next pass. */
const REFILLED_BY_TICK = new Set(["skip", "cancel", "disqualify"]);

type EntryStatus =
  | "waiting"
  | "called"
  | "in_room"
  | "presenting"
  | "completed"
  | "cancelled"
  | "disqualified";

export interface DemoTeam {
  repoId: number;
  name: string;
  members: NonNullable<QueueEntry["repo_members"]>;
  /** H34 */
  callCount?: number;
  /** H30 */
  busyMinutes?: number;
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
  | "review-completed";

export interface JudgingDemoEvent {
  action: JudgingDemoAction;
  entryId: number | null;
}

/** Same object until something changes. */
export interface JudgingDemoSnapshot {
  paused: boolean;
  activeId: number | null;
  activeStatus: "in_room" | "presenting" | null;
  timerPaused: boolean;
  /** Longest at the door first. */
  calledIds: number[];
  waitingIds: number[];
  completedIds: number[];
  /** With a complete evaluation. */
  reviewedIds: number[];
  finishedOne: boolean;
}

interface DemoEntry extends QueueEntry {
  status: EntryStatus;
  /** Epoch ms until which a member is judged elsewhere; null when free. */
  busyUntil: number | null;
}

function conflict(message: string, details?: Record<string, unknown>): ApiError {
  return new ApiError(409, "conflict", message, details);
}

export class JudgingDemoEngine {
  readonly teams: ReadonlyMap<number, DemoTeam>;
  private entries: DemoEntry[] = [];
  private reviews = new Map<number, AttemptReview>();
  private sessions = new Map<number, JudgingSession>();
  private paused = false;
  private readonly targetSeconds = 6 * 60;
  private readonly preparationSeconds = 2 * 60;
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
      reviewedIds: [...this.reviews.values()]
        .filter((review) => review.status === "submitted")
        .map((review) => review.attempt_id),
      finishedOne: this.finishedOne,
    };
    return this.snapshot;
  };

  tick(): void {
    this.topUp();
  }

  listRooms(): Room[] {
    return [this.room()];
  }

  roomView(): RoomView {
    const callIn = callEstimates(this.estimateQueue());
    return {
      room: this.room(),
      state: {
        room_id: DEMO_ROOM_ID,
        is_paused: this.paused,
        max_in_waiting_area: MAX_IN_WAITING_AREA,
        updated_at: this.iso(),
      },
      challenge: {
        id: DEMO_CHALLENGE_ID,
        title: this.content.challengeTitle,
        enterprise_name: this.content.enterpriseName,
        queue_group_id: DEMO_QUEUE_GROUP_ID,
        challenge_count: 1,
        judging_panel_criteria: this.content.panel,
        scoring: "each_judge",
      },
      active: this.publicEntry(this.active()),
      called: this.called().map((entry) => ({
        ...this.publicEntry(entry),
        position: this.shownPosition(entry),
      })),
      next: this.waiting().map((entry, index) => ({
        ...this.publicEntry(entry),
        position: this.shownPosition(entry),
        eta_minutes: Math.round(callIn(index + 1)),
      })),
      firstWaitingPosition: this.called().length + 1,
      has_called: true,
      crossRoomSkips: this.waiting()
        .filter((entry) => this.isBusy(entry))
        .map((entry) => ({
          entryId: entry.id,
          position: this.shownPosition(entry),
          reason: "busy_member" as const,
          blockingRoomId: DEMO_ROOM_ID + 1,
          blockingRoomName: this.content.otherRoomName,
          blockingTeamName: entry.repo_name ?? "",
          blockingStatus: "presenting",
          positionPreserved: true as const,
        })),
      evaluated: this.evaluated(),
    };
  }

  /** Evaluations still to finish first, then the latest team out of the room. */
  private evaluated(): EvaluatedEntry[] {
    const rank = (entry: EvaluatedEntry) => Number(entry.review_status === "submitted");
    return this.withStatus("completed")
      .map((entry) => ({
        ...this.publicEntry(entry),
        review_status: (this.reviews.get(entry.id)?.status ??
          null) as EvaluatedEntry["review_status"],
        scores: this.reviews.get(entry.id)?.scores ?? null,
      }))
      .sort(
        (a, b) =>
          rank(a) - rank(b) || Date.parse(b.completed_at ?? "") - Date.parse(a.completed_at ?? ""),
      );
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

  /** H39 */
  pace(startingEntryId?: number): RoomPace {
    const now = this.now();
    const targetMinutes = this.targetSeconds / 60;
    const queue = this.estimateQueue(startingEntryId);
    const pendingTeams = this.waiting().length + this.called().length;
    const remainingMinutes = Math.max(0, (this.closesAt - now) / 60_000);
    const figures = paceFigures(queue, { pendingTeams, remainingMinutes, targetMinutes });
    return {
      roomId: DEMO_ROOM_ID,
      desiredMinutesPerTeam: targetMinutes,
      configuredPreparationSeconds: this.preparationSeconds,
      configuredPresentationSeconds: this.targetSeconds,
      estimatedCycleMinutes: targetMinutes + this.preparationSeconds / 60,
      judgingClosesAt: this.iso(this.closesAt),
      estimatedFinishAt:
        pendingTeams > 0 || this.active() ? this.iso(now + figures.requiredMinutes * 60_000) : null,
      exceedsJudgingClose: figures.insufficientTime,
      roomCount: 1,
      pendingCount: pendingTeams,
      remainingMinutes,
      ...figures,
      calledTooLongThresholdMinutes: CALLED_TOO_LONG_MINUTES,
    };
  }

  search(query: string): QueueSearchResult[] {
    const term = normalizeSearchText(query);
    return [...this.entries]
      .sort(byPosition)
      .filter((entry) => normalizeSearchText(entry.repo_name ?? "").includes(term))
      .map((entry) => {
        const review = this.reviews.get(entry.id);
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

  entryOfRepo(repoId: number): QueueEntry | null {
    return this.publicEntry(this.entries.find((entry) => entry.repo_id === repoId) ?? null);
  }

  // H35

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      // H35
      const released = this.called();
      const order = this.activeOrder().filter((entry) => !released.includes(entry));
      for (const entry of released) this.release(entry);
      this.renumber([...released, ...order]);
    }
    this.emit(paused ? "pause-room" : "resume-room", null);
    this.topUp();
  }

  // H29-H34, H37

  /** Mirrors `POST /api/queue/entries/:id/:action`. */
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

  moveTo(entryId: number, position: number): QueueEntry {
    const entry = this.entry(entryId);
    this.assertFrom(entry, ["waiting", "called"], "move-to");
    this.assertFree(entry);
    const calledBefore = this.called().filter((other) => other !== entry).length;
    this.placeAtWaitingRank(entry, position - calledBefore);
    this.release(entry);
    this.emit("move-to", entry.id);
    this.topUp();
    return this.publicEntry(entry);
  }

  // H36, H37

  review(entryId: number): AttemptReview {
    this.entry(entryId);
    const stored = this.reviews.get(entryId);
    return stored ? { ...stored, scores: { ...stored.scores } } : this.blankReview(entryId);
  }

  private blankReview(entryId: number): AttemptReview {
    return {
      attempt_id: entryId,
      scoring: "each_judge",
      scorer: null,
      editable: true,
      sheet_id: null,
      scores: {},
      notes: null,
      status: "draft",
      total: null,
      created_at: null,
      updated_at: null,
      private_notes: null,
      peers: [],
    };
  }

  saveReview(entryId: number, patch: Record<string, unknown>): AttemptReview {
    this.entry(entryId);
    const { panel } = this.content;
    const answers = Object.entries((patch.scores ?? {}) as Record<string, unknown>);
    const invalid = validateAnswers(
      panel,
      Object.fromEntries(answers.filter(([, value]) => value !== null)),
      { requireAll: false },
    );
    if (invalid.length)
      throw new ApiError(400, "bad_request", "Invalid answers", { errors: invalid });

    const current = this.review(entryId);
    const scores = { ...current.scores, ...Object.fromEntries(answers) };
    const notes = typeof patch.notes === "string" ? patch.notes : current.notes;
    const privateNotes =
      typeof patch.privateNotes === "string" ? patch.privateNotes : current.private_notes;
    if (privateNotes !== current.private_notes) {
      current.private_notes = privateNotes;
      this.reviews.set(entryId, current);
    }
    if (notes === current.notes && JSON.stringify(scores) === JSON.stringify(current.scores))
      return current;

    const at = this.iso();
    const complete = sheetComplete(panel, { scores, notes });
    const review: AttemptReview = {
      ...current,
      scores,
      notes,
      status: complete ? "submitted" : "draft",
      total: weightedTotal(panel, scores),
      created_at: current.created_at ?? at,
      updated_at: at,
    };
    this.reviews.set(entryId, review);
    this.emit(
      complete && current.status !== "submitted" ? "review-completed" : "review-saved",
      entryId,
    );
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
      photoUrl: null,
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
        ...this.blankReview(entry.id),
        scores: { ...evaluated.scores },
        notes: evaluated.notes,
        status: "submitted",
        total: weightedTotal(this.content.panel, evaluated.scores),
        created_at: entry.completed_at ?? at,
        updated_at: entry.completed_at ?? at,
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

  /** The API's `positions.ts`: the called teams enter first, then the queue. */
  private shownPosition(entry: DemoEntry): number {
    return [...this.called(), ...this.waiting()].indexOf(entry) + 1;
  }

  /** The demo plays one open room of a queue already under way. */
  private estimateQueue(startingEntryId?: number): EstimateQueue {
    const active = this.active();
    return {
      presentationMinutes: this.targetSeconds / 60,
      preparationMinutes: this.preparationSeconds / 60,
      startsInMinutes: 0,
      started: true,
      rooms: [
        {
          paused: this.paused,
          capacity: MAX_IN_WAITING_AREA,
          atDoor: this.called().length,
          team: active ? this.teamInRoom(active, startingEntryId) : null,
        },
      ],
    };
  }

  private teamInRoom(entry: DemoEntry, startingEntryId?: number) {
    if (entry.id === startingEntryId) return { presenting: true, elapsedMinutes: 0 };
    if (entry.status === "presenting")
      return { presenting: true, elapsedMinutes: this.presentedSeconds(entry) / 60 };
    const entered = entry.room_entered_at ?? entry.called_at;
    const elapsedMinutes = entered ? (this.now() - Date.parse(entered)) / 60_000 : 0;
    return { presenting: false, elapsedMinutes };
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
      target === "called" ? ["waiting", "completed"] : ["waiting", "called"],
      "manual-call",
    );
    this.assertFree(entry);
    if (target === "in_room") this.assertRoomFree();
    if (entry.status === "completed") {
      this.place(entry, "top");
      this.release(entry);
      entry.completed_at = null;
    }
    entry.status = target;
    entry.assigned_room_id = DEMO_ROOM_ID;
    entry.called_at ??= this.iso();
  }

  /** H29, H30: busy teams are skipped in place. */
  private topUp(): void {
    while (!this.paused && this.withStatus("called").length < MAX_IN_WAITING_AREA) {
      const next = this.waiting().find((entry) => !this.isBusy(entry));
      if (!next) return;
      next.status = "called";
      next.assigned_room_id = DEMO_ROOM_ID;
      next.called_at = this.iso();
      this.emit("call", next.id);
    }
  }

  // Same positions as the API's `ordering.ts`: dense 1..N over waiting and called.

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
    if (action === "complete") this.finishedOne = true;
    this.snapshot = null;
    for (const listener of [...this.listeners]) listener(event);
  }
}

function byPosition(a: DemoEntry, b: DemoEntry): number {
  return (
    (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.id - b.id
  );
}
