// H59

import { handleEditableTableGridKeyDown } from "@/components/common/editable-table-grid";

export const GRID = "schedule";

export function handleScheduleGridKeyDown(event: React.KeyboardEvent<HTMLElement>): boolean {
  return handleEditableTableGridKeyDown(event, GRID);
}
