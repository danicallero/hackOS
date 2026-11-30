interface FunnelSource {
  application?: { capacity: number | null } | null;
  counts_by_status?: Record<string, number>;
  accepted_internal_by_wave?: Array<{ wave: number; count: number }>;
  draft_count?: number;
  overview?: { left_waitlist?: number };
}

/**
 * H27 funnel. Every non-draft response sits in exactly one bucket, so the
 * buckets add up to `total`. `placesTaken` is what counts against capacity:
 * accepted (unsent or sent) plus confirmed.
 */
export interface ApplicationFunnel {
  total: number;
  drafts: number;
  inReview: number;
  waitlist: number;
  acceptedUnsent: number;
  acceptedInternalByWave: Array<{ wave: number; count: number }>;
  acceptedSent: number;
  confirmed: number;
  /** Gave up a place they had been offered. */
  declined: number;
  /** Left the waitlist without ever being offered a place. */
  leftWaitlist: number;
  expired: number;
  rejectedUnsent: number;
  rejectedSent: number;
  /** Accepted by us, whether or not confirmed (confirmed included). */
  acceptedTotal: number;
  rejectedTotal: number;
  placesTaken: number;
  capacity: number | null;
}

export function applicationFunnel(stats: FunnelSource): ApplicationFunnel {
  const c = stats.counts_by_status ?? {};
  const n = (key: string) => c[key] ?? 0;
  const total = Object.entries(c)
    .filter(([status]) => status !== "draft")
    .reduce((sum, [, count]) => sum + count, 0);
  const leftWaitlist = stats.overview?.left_waitlist ?? 0;
  const acceptedUnsent = n("accepted_internal");
  const acceptedSent = n("accepted");
  const confirmed = n("confirmed");
  const placesTaken = acceptedUnsent + acceptedSent + confirmed;
  const capacity = stats.application?.capacity ?? null;
  return {
    total,
    drafts: stats.draft_count ?? 0,
    inReview: n("review"),
    waitlist: n("waitlist") + n("waitlist_internal"),
    acceptedUnsent,
    acceptedInternalByWave: stats.accepted_internal_by_wave ?? [],
    acceptedSent,
    confirmed,
    declined: n("declined") - leftWaitlist,
    leftWaitlist,
    expired: n("expired"),
    rejectedUnsent: n("rejected_internal"),
    rejectedSent: n("rejected"),
    acceptedTotal: placesTaken,
    rejectedTotal: n("rejected_internal") + n("rejected"),
    placesTaken,
    capacity,
  };
}
