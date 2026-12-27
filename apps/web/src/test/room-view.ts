import type { AttemptReview, QueueEntry, RoomView } from "@/lib/queue";

export const queueEntry = (id: number, status: string, patch: Partial<QueueEntry> = {}) =>
  ({
    id,
    challenge_id: 1,
    repo_id: id,
    assigned_room_id: null,
    status,
    position: id,
    call_count: 0,
    called_at: null,
    presentation_started_at: null,
    completed_at: null,
    precalled_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    repo_name: `Team ${id}`,
    ...patch,
  }) as QueueEntry;

export const roomView = (id: number, patch: Partial<RoomView> = {}): RoomView => ({
  room: { id, name: `Room ${id}`, location: null } as RoomView["room"],
  state: { is_paused: false } as RoomView["state"],
  challenge: { id, title: `Challenge ${id}`, enterprise_name: "Sponsor", queue_group_id: id },
  active: null,
  called: [],
  next: [],
  has_called: true,
  crossRoomSkips: [],
  ...patch,
});

export const attemptReview = (patch: Partial<AttemptReview> = {}): AttemptReview => ({
  attempt_id: 20,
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
  ...patch,
});
