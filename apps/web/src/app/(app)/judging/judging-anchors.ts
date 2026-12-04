/**
 * Stable DOM hooks of the judging workspace (H29-H39), rendered as
 * `data-judging-anchor`. A guided tour or a test finds regions and actions
 * through these values, never through classes or copy. Rename one only
 * together with its consumers (`docs/judging-demo.md`).
 */
export const JUDGING_ANCHORS = {
  room: "room",
  stats: "stats",
  viewProject: "view-project",
  pauseRoom: "pause-room",
  waitingRoom: "waiting-room",
  notify: "notify",
  bringIn: "bring-in",
  entryMenu: "entry-menu",
  queue: "queue",
  search: "search",
  call: "call",
  skip: "skip",
  project: "project",
  openProject: "open-project",
  timers: "timers",
  start: "start",
  timerToggle: "timer-toggle",
  sendBack: "send-back",
  review: "review",
  criteria: "criteria",
  notes: "notes",
  saveDraft: "save-draft",
  submitReview: "submit-review",
  demoBanner: "demo-banner",
  demoTour: "demo-tour",
  demoReset: "demo-reset",
  demoExit: "demo-exit",
} as const;

export type JudgingAnchor = (typeof JUDGING_ANCHORS)[keyof typeof JUDGING_ANCHORS];

/** Props that mark an element as an anchor; `entryId` tells repeated rows apart. */
export function judgingAnchor(anchor: JudgingAnchor, entryId?: number) {
  return { "data-judging-anchor": anchor, "data-entry-id": entryId };
}

export function judgingAnchorSelector(anchor: JudgingAnchor, entryId?: number): string {
  const entry = entryId === undefined ? "" : `[data-entry-id="${entryId}"]`;
  return `[data-judging-anchor="${anchor}"]${entry}`;
}
