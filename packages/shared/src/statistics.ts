export const STATISTICS_PARTICIPANT_STATUSES = [
  "accepted_internal",
  "accepted",
  "confirmed",
] as const;

export type StatisticsParticipantStatus = (typeof STATISTICS_PARTICIPANT_STATUSES)[number];

/** H14/H27: pending decisions for one application form. */
export interface InternalDecisionWaveCount {
  status: "accepted_internal" | "rejected_internal" | "waitlist_internal";
  wave: number;
  count: number;
}
