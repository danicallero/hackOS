// H59

import {
  commitAndNavigateEditableTableCell,
  handleEditableTableGridKeyDown,
  refocusEditableTableCell,
} from "@/components/common/editable-table-grid";
import { editingNavigationDirection, scheduleNavigationDirection } from "./schedule-model";

export function handleScheduleGridKeyDown(event: React.KeyboardEvent<HTMLElement>): boolean {
  return handleEditableTableGridKeyDown(event, "schedule", scheduleNavigationDirection);
}

/**
 * H59: `activate: false` so refocusing does not reopen the editor; without it focus falls to
 * <body>.
 */
export function refocusScheduleCell(element: HTMLElement): void {
  refocusEditableTableCell(element, "schedule");
}

export async function commitAndNavigate(
  event: React.KeyboardEvent<HTMLElement>,
  commit: () => Promise<boolean>,
): Promise<boolean> {
  return commitAndNavigateEditableTableCell(event, "schedule", commit, editingNavigationDirection);
}
