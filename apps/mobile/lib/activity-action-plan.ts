export type ActivityActionKey = "reminder" | "calendar" | "scanner" | "edit" | "staff";
type PlannedAction = { key: ActivityActionKey; primary: boolean };

const SCAN_WINDOW_MS = 30 * 60_000;

/** H45: every action stays available at any time; the moment only picks the highlighted one. */
export function planActivityActions({
  now,
  startsAt,
  endsAt,
  reminderOn,
  canScan,
  canEdit,
  hasStaffSheet,
}: {
  now: number;
  startsAt: string;
  endsAt: string;
  /** Null while the preference is unknown. */
  reminderOn: boolean | null;
  canScan: boolean;
  canEdit: boolean;
  hasStaffSheet: boolean;
}): PlannedAction[] {
  const upcoming = now < Date.parse(startsAt);
  const scanTime =
    canScan &&
    now >= Date.parse(startsAt) - SCAN_WINDOW_MS &&
    now < Date.parse(endsAt) + SCAN_WINDOW_MS;
  const runsIt = canScan || canEdit;
  const plan: PlannedAction[] = [];
  if (canScan) plan.push({ key: "scanner", primary: scanTime });
  if (canEdit) plan.push({ key: "edit", primary: !scanTime });
  if (reminderOn !== null)
    plan.push({ key: "reminder", primary: upcoming && !reminderOn && !runsIt });
  if (!runsIt) plan.push({ key: "calendar", primary: false });
  if (hasStaffSheet) plan.push({ key: "staff", primary: false });
  return plan.sort((a, b) => Number(b.primary) - Number(a.primary));
}
