import type { QueueEntry, RoomView } from "@/lib/queue";

type OperatorQueueFilter = "all" | "attention" | "waiting" | "called" | "live";

type OperatorEntryKind = "active" | "called" | "waiting";

interface OperatorEntryRow {
  entry: QueueEntry;
  kind: OperatorEntryKind;
  room: RoomView;
  destinationRooms?: RoomView[];
}

function queueKey(room: RoomView): string {
  const challenge = room.challenge as (RoomView["challenge"] & { queue_group_id?: number }) | null;
  return `queue:${challenge?.queue_group_id ?? challenge?.id ?? room.room.id}`;
}

/**
 * H29-H34: only the next waiting team per room, so the default board stays quiet on long
 * queues.
 */
export function operatorRows(room: RoomView, filter: OperatorQueueFilter): OperatorEntryRow[] {
  const rows: OperatorEntryRow[] = [];
  if ((filter === "all" || filter === "live") && room.active) {
    rows.push({ entry: room.active, kind: "active", room });
  }
  if (filter === "all" || filter === "attention" || filter === "called") {
    rows.push(...room.called.map((entry) => ({ entry, kind: "called" as const, room })));
  }
  if (filter === "all" || filter === "waiting") {
    rows.push(...room.next.map((entry) => ({ entry, kind: "waiting" as const, room })));
  }
  if (filter === "attention") {
    const firstWaiting = room.next[0];
    if (firstWaiting) rows.push({ entry: firstWaiting, kind: "waiting", room });
  }
  return rows;
}

/**
 * H29, H30, H41, H46: a queue shared by several rooms appears once; called and active entries
 * stay with their room.
 */
export function operatorRowsForRooms(
  rooms: RoomView[],
  filter: OperatorQueueFilter,
): OperatorEntryRow[] {
  const destinationByQueue = new Map<string, RoomView[]>();
  for (const room of rooms) {
    const key = queueKey(room);
    destinationByQueue.set(key, [...(destinationByQueue.get(key) ?? []), room]);
  }

  const seenWaiting = new Set<string>();
  return rooms.flatMap((room) =>
    operatorRows(room, filter).filter((row) => {
      if (row.kind !== "waiting") return true;
      const key = `${queueKey(room)}:${row.entry.repo_id}`;
      if (seenWaiting.has(key)) return false;
      seenWaiting.add(key);
      row.destinationRooms = destinationByQueue.get(queueKey(room));
      return true;
    }),
  );
}

/** Teams, not entries: rooms share queues and a team can wait in several (H30, H46). */
export function queuedTeams(rooms: RoomView[]): number {
  return new Set(rooms.flatMap((room) => [...room.called, ...room.next]).map((e) => e.repo_id))
    .size;
}

export function sortOperatorRows(rows: OperatorEntryRow[]): OperatorEntryRow[] {
  const kindOrder: Record<OperatorEntryKind, number> = { called: 0, waiting: 1, active: 2 };
  return [...rows].sort((a, b) => {
    const kindDifference = kindOrder[a.kind] - kindOrder[b.kind];
    if (kindDifference !== 0) return kindDifference;
    // Rooms of different queues number their teams apart, so the longest wait goes first.
    if (a.kind === "called") {
      const calledAtA = a.entry.called_at ? Date.parse(a.entry.called_at) : Number.MAX_SAFE_INTEGER;
      const calledAtB = b.entry.called_at ? Date.parse(b.entry.called_at) : Number.MAX_SAFE_INTEGER;
      return calledAtA - calledAtB || a.entry.id - b.entry.id;
    }
    const positionA = a.entry.position ?? Number.MAX_SAFE_INTEGER;
    const positionB = b.entry.position ?? Number.MAX_SAFE_INTEGER;
    return positionA - positionB || a.entry.id - b.entry.id;
  });
}
