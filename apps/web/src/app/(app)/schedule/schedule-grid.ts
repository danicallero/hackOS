// H59

import {
  commitAndNavigateEditableTableCell,
  editableTableCellFocus,
  handleEditableTableGridKeyDown,
} from "@/components/common/editable-table-grid";
import { editingNavigationDirection, scheduleNavigationDirection } from "./schedule-model";

export function handleScheduleGridKeyDown(event: React.KeyboardEvent<HTMLElement>): boolean {
  return handleEditableTableGridKeyDown(event, "schedule", scheduleNavigationDirection);
}

/** H59: without it, focus falls to <body> when the editor closes. */
export function scheduleCellFocus(element: HTMLElement): () => void {
  return editableTableCellFocus(element, "schedule");
}

export async function commitAndNavigate(
  event: React.KeyboardEvent<HTMLElement>,
  commit: () => Promise<boolean>,
): Promise<boolean> {
  return commitAndNavigateEditableTableCell(event, "schedule", commit, editingNavigationDirection);
}
