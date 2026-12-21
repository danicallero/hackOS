/** Public TV GitHub pulse contract shared by API and web (H18). */

export interface TvPulseBucket {
  startsAt: string;
  commits: number;
  pullRequests: number;
  merged: number;
  /** Distinct projects with a commit or PR in the slot. */
  projects: number;
}

export interface TvPulse {
  window: { from: string | null; to: string | null };
  totals: { commits: number; pullRequests: number; merged: number; activeTeams: number };
  buckets: TvPulseBucket[];
}
