import { CAPABILITIES } from "@hackos/shared/capabilities";

/**
 * The photo route admits the same holders as the roster. Staff identify the person in front of
 * them, so the public-profile photo switch does not apply (#934).
 */
export const SCANNER_ROSTER_CAPABILITIES = [
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.PRESENCE_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
  CAPABILITIES.LOGISTICS_STATS,
  CAPABILITIES.SCHEDULE_MANAGE,
] as const;
