export type SignalKind = "in" | "out" | "activity";

export interface PresenceSignal {
  id: number;
  source: "door" | "activity" | "help";
  /** H65: "help" contacts are shown but never edited here. */
  kind: SignalKind | "help";
  occurredAt: string;
  activityId: number | null;
  activityName: string | null;
  category: string | null;
  notes: string | null;
  // null = system-generated (event-end automatic exit)
  recordedBy: { userId: number; name: string | null; surname: string | null } | null;
}

export interface CertaintyWindow {
  start: string;
  deadline: string;
  securedUntil: string | null;
  status: "secured" | "provisional" | "invalid";
  openedBy: "in" | "activity";
  closedBy: SignalKind | null;
  conflict: boolean;
}

// Illegal in→in pair (H24): the fix must land strictly inside (from, to).
export interface PresenceConflict {
  firstLogId: number;
  secondLogId: number;
  from: string;
  to: string;
}

export interface PresenceTimeline {
  certaintyWindowMinutes: number;
  activities: Array<{ id: number; name: string; category: string }>;
  signals: PresenceSignal[];
  conflicts: PresenceConflict[];
  windows: CertaintyWindow[];
}
