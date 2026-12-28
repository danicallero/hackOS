/** H29-H39: rename an anchor only together with its consumers (docs/features/judging-demo.md). */
export const JUDGING_ANCHORS = {
  room: "room",
  stats: "stats",
  teams: "teams",
  pauseRoom: "pause-room",
  waitingRoom: "waiting-room",
  notify: "notify",
  bringIn: "bring-in",
  entryMenu: "entry-menu",
  toFinish: "to-finish",
  evaluated: "evaluated",
  openEvaluated: "open-evaluated",
  callBack: "call-back",
  queue: "queue",
  search: "search",
  call: "call",
  skip: "skip",
  project: "project",
  openProject: "open-project",
  timers: "timers",
  start: "start",
  nextTeam: "next-team",
  endPresentation: "end-presentation",
  stageMenu: "stage-menu",
  pauseTimer: "pause-timer",
  review: "review",
  criteria: "criteria",
  notes: "notes",
  privateNotes: "private-notes",
  demoBanner: "demo-banner",
  demoTour: "demo-tour",
  demoReset: "demo-reset",
  demoExit: "demo-exit",
} as const;

export type JudgingAnchor = (typeof JUDGING_ANCHORS)[keyof typeof JUDGING_ANCHORS];

export function judgingAnchor(anchor: JudgingAnchor, entryId?: number) {
  return { "data-judging-anchor": anchor, "data-entry-id": entryId };
}

export function judgingAnchorSelector(anchor: JudgingAnchor, entryId?: number): string {
  const entry = entryId === undefined ? "" : `[data-entry-id="${entryId}"]`;
  return `[data-judging-anchor="${anchor}"]${entry}`;
}
