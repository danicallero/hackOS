/** H18 */

export interface TvPulseBucket {
  startsAt: string;
  commits: number;
  pullRequests: number;
  merged: number;
  projects: number;
}

export interface TvPulse {
  window: { from: string | null; to: string | null };
  totals: { commits: number; pullRequests: number; merged: number; activeTeams: number };
  buckets: TvPulseBucket[];
  /** Index of the bucket containing now; null outside the window. */
  current: number | null;
}
