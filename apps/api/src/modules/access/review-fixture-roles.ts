import { CAPABILITIES } from "@hackos/shared/capabilities";

/** H8 */
const STAFF_CAPABILITIES = [
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.PRESENCE_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
] as const;
/**
 * Queue and project routes enforce the synthetic boundary for this role
 * (queue/fixture-boundary.ts).
 */
const QUEUE_OPERATOR_CAPABILITIES = [
  CAPABILITIES.QUEUE_STATUS,
  CAPABILITIES.QUEUE_OPERATE,
  CAPABILITIES.JUDGE_PANEL,
  CAPABILITIES.PROJECTS_READ,
  CAPABILITIES.PROJECTS_EDIT,
] as const;
export const REVIEW_FIXTURE_ROLES = {
  "staff-exit-operator": {
    name: "App review exit staff",
    position: -900000,
    capabilities: STAFF_CAPABILITIES,
  },
  "staff-queue-operator": {
    name: "App review queue staff",
    position: -900001,
    capabilities: QUEUE_OPERATOR_CAPABILITIES,
  },
} as const;
