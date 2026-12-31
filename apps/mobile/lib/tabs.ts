import { CAPABILITIES } from "@hackos/shared/capabilities";
import { Platform } from "react-native";
import type { OverflowTabKey } from "./overflow-tabs";

export type TabKey = "schedule" | "scan" | OverflowTabKey;

export interface PersonalTabContext {
  hasQueueItems: boolean;
}

const NO_PERSONAL_QUEUE: PersonalTabContext = { hasQueueItems: false };

const STAFF_SCAN_CAPABILITIES = [
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.PRESENCE_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
] as const;

export function has(capabilities: string[], capability: string): boolean {
  return capabilities.includes(capability) || capabilities.includes(CAPABILITIES.ADMIN_ALL);
}

/** H19/H20: the authenticated shell already requires event access. Projects must be reachable before queue enrollment. */
export function canSeeMyQueue(_capabilities: string[], _context: PersonalTabContext): boolean {
  return true;
}

export function isOperator(capabilities: string[]): boolean {
  return STAFF_SCAN_CAPABILITIES.some((cap) => has(capabilities, cap));
}

export function canViewStaffStatistics(capabilities: string[]): boolean {
  return isOperator(capabilities) || has(capabilities, CAPABILITIES.LOGISTICS_STATS);
}

/** H27: event-wide figures, the same gate as `GET /api/logistics/stats`. */
export function canViewEventStatistics(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.LOGISTICS_STATS);
}

/**
 * #935: global sponsor administrators link NFC tags to sponsor stands by
 * tapping them. The same `sponsors:manage` gate as the web Stands page.
 */
export function canManageStands(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.SPONSORS_MANAGE);
}

export function canReviewApplications(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.APPLICATIONS_REVIEW);
}

export function canDecideApplications(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.APPLICATIONS_DECIDE);
}

/** H57: the same gate as reading a response in the API. */
export function canSeeApplications(capabilities: string[]): boolean {
  return canReviewApplications(capabilities) || canDecideApplications(capabilities);
}

/** H61-H67: any help desk capability opens the Help desk tab; routes and actions are gated per screen. */
export function canUseHelpDesk(capabilities: string[]): boolean {
  return [
    CAPABILITIES.HELPDESK_REQUEST,
    CAPABILITIES.HELPDESK_OFFER,
    CAPABILITIES.HELPDESK_COVERAGE,
  ].some((capability) => has(capabilities, capability));
}

/** H48/H59: schedule:manage implies read of the full run-of-show. */
export function canReadFullSchedule(capabilities: string[]): boolean {
  return (
    has(capabilities, CAPABILITIES.SCHEDULE_READ) || has(capabilities, CAPABILITIES.SCHEDULE_MANAGE)
  );
}

export function canManageSchedule(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.SCHEDULE_MANAGE);
}

export function canScanActivities(capabilities: string[]): boolean {
  return has(capabilities, CAPABILITIES.ACTIVITY_SCAN);
}

/** Queue controls are a separate work surface from the offline scanners. */
export function canOperateQueues(capabilities: string[]): boolean {
  return (
    has(capabilities, CAPABILITIES.QUEUE_OPERATE) || has(capabilities, CAPABILITIES.QUEUE_ADMIN)
  );
}

/** Queue-only operators get Queue operations in the bar; scanner operators use Others. */
export function queueOperationsInPrimaryBar(capabilities: string[]): boolean {
  return canOperateQueues(capabilities) && !isOperator(capabilities);
}

/**
 * H22/H55: which tabs a signed-in user sees, driven by effective capabilities
 * and concrete personal-resource facts (never by illustrative `role` or a
 * role name such as "Participant").
 */
export function visibleTabs(
  capabilities: string[],
  context: PersonalTabContext = NO_PERSONAL_QUEUE,
): TabKey[] {
  return [...primaryTabs(capabilities, context), ...overflowTabs(capabilities, context)];
}

/**
 * Tabs shown directly in the custom tab bar. Every account in the event-access shell can open My Projects before its
 * first draft or queue entry.
 * The bar reserves a separate
 * Others circle only when the complete set is crowded. Operators prioritize
 * their daily tools here; five destinations fit directly, while larger sets
 * use four direct tabs plus Others.
 */
export function primaryTabs(
  capabilities: string[],
  context: PersonalTabContext = NO_PERSONAL_QUEUE,
): TabKey[] {
  if (queueOperationsInPrimaryBar(capabilities)) {
    return ["schedule", "operations"];
  }
  if (!isOperator(capabilities)) {
    return ["schedule", ...(canSeeMyQueue(capabilities, context) ? (["queue"] as const) : [])];
  }

  return ["schedule", "scan"];
}

export function overflowTabs(
  capabilities: string[],
  context: PersonalTabContext = NO_PERSONAL_QUEUE,
): OverflowTabKey[] {
  // H61-H67: Help desk leads the overflow, so it lands in the centre of the bar for staff.
  const helpDesk = canUseHelpDesk(capabilities) ? (["help-desk"] as const) : [];
  if (!isOperator(capabilities) && !canOperateQueues(capabilities))
    return [...helpDesk, "diary", "account"];
  // H19/H20: projects are a primary destination only for attendees who present them; staff reach them from Others.
  return [
    ...helpDesk,
    "diary",
    ...(canSeeMyQueue(capabilities, context) ? (["queue"] as const) : []),
    ...(isOperator(capabilities) && canOperateQueues(capabilities)
      ? (["operations"] as const)
      : []),
    // H55: Account is always the last destination, nearest the thumb.
    "account",
  ];
}

/** True only when the complete tab set cannot fit as five direct destinations. */
export function shouldUseOverflowMenu(
  capabilities: string[],
  context: PersonalTabContext = NO_PERSONAL_QUEUE,
): boolean {
  // Five destinations still fit as ordinary direct tabs. Others is reserved
  // for a genuinely crowded navigation set, where the bar keeps four direct
  // cells and moves the remaining destinations behind the native menu.
  return visibleTabs(capabilities, context).length > 5;
}

/**
 * True on real iPad hardware, and identically true for this same iPad build
 * running "Designed for iPad" on an Apple Silicon Mac: UIKit reports both
 * as the `.pad` interface idiom. Idiom, unlike a size-class check, is fixed
 * for the process lifetime, so this doesn't flip mid-session as a Mac window
 * is resized. Other layouts use this seam for regular-width native Stack
 * header behavior; the custom tab bar itself stays in one cross-platform
 * geometry.
 */
export function isPadIdiom(): boolean {
  return isPadIdiomForPlatform(Platform);
}

/** Pure seam for navigation tests; avoids reloading React Native modules. */
export function isPadIdiomForPlatform(platform: { OS: string; isPad?: boolean }): boolean {
  return platform.OS === "ios" && platform.isPad === true;
}
