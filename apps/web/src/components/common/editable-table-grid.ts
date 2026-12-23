"use client";

/**
 * H46, H59: a cell owns one focusable trigger; each surface keeps its own data prefix and save
 * rules.
 */

type EditableTableNavigationDirection =
  | "next"
  | "previous"
  | "nextInRow"
  | "previousInRow"
  | "nextInColumn"
  | "previousInColumn";

type DirectionReader = (event: {
  key: string;
  shiftKey?: boolean;
}) => EditableTableNavigationDirection | null;

type CellAddress = { row: string; column: string };

function dataAttribute(prefix: string, part: "cell" | "row" | "column"): string {
  return `data-${prefix}-${part}`;
}

function cellAddress(element: HTMLElement, prefix: string): CellAddress | null {
  const cell = element.closest<HTMLElement>(`[${dataAttribute(prefix, "cell")}="true"]`);
  const rowKey = dataAttribute(prefix, "row");
  const columnKey = dataAttribute(prefix, "column");
  if (!cell?.getAttribute(rowKey) || !cell.getAttribute(columnKey)) return null;
  return { row: cell.getAttribute(rowKey) ?? "", column: cell.getAttribute(columnKey) ?? "" };
}

function cellElements(prefix: string): HTMLElement[] {
  const cellKey = dataAttribute(prefix, "cell");
  const focusableKey = `data-${prefix}-focusable`;
  return Array.from(document.querySelectorAll<HTMLElement>(`[${cellKey}="true"]`)).filter(
    (cell) => {
      const target = cell.querySelector<HTMLElement>(`[${focusableKey}="true"]`);
      return (
        target !== null &&
        !target.hasAttribute("disabled") &&
        // Skips columns hidden at this width; jsdom has no layout, so only `hidden` is checked
        // there.
        target.checkVisibility?.() !== false
      );
    },
  );
}

function navigationTarget(
  element: HTMLElement,
  direction: EditableTableNavigationDirection,
  prefix: string,
  skipsSelection = false,
): CellAddress | null {
  const current = cellAddress(element, prefix);
  if (!current) return null;

  const cells = cellElements(prefix).filter(
    (cell) =>
      !skipsSelection || !cell.querySelector(`[role="checkbox"][data-${prefix}-focusable="true"]`),
  );
  const currentIndex = cells.findIndex((cell) => {
    const rowKey = dataAttribute(prefix, "row");
    const columnKey = dataAttribute(prefix, "column");
    return (
      cell.getAttribute(rowKey) === current.row && cell.getAttribute(columnKey) === current.column
    );
  });
  if (currentIndex === -1) return null;

  let candidates: HTMLElement[];
  let targetIndex: number;
  const rowKey = dataAttribute(prefix, "row");
  const columnKey = dataAttribute(prefix, "column");
  if (direction === "next" || direction === "previous") {
    candidates = cells;
    targetIndex = currentIndex + (direction === "next" ? 1 : -1);
  } else if (direction === "nextInRow" || direction === "previousInRow") {
    candidates = cells.filter((cell) => cell.getAttribute(rowKey) === current.row);
    const rowIndex = candidates.findIndex(
      (cell) => cell.getAttribute(columnKey) === current.column,
    );
    targetIndex = rowIndex + (direction === "nextInRow" ? 1 : -1);
  } else {
    candidates = cells.filter((cell) => cell.getAttribute(columnKey) === current.column);
    const columnIndex = candidates.findIndex((cell) => cell.getAttribute(rowKey) === current.row);
    targetIndex = columnIndex + (direction === "nextInColumn" ? 1 : -1);
  }

  const target = candidates[targetIndex];
  if (!target?.getAttribute(rowKey) || !target.getAttribute(columnKey)) return null;
  return {
    row: target.getAttribute(rowKey) ?? "",
    column: target.getAttribute(columnKey) ?? "",
  };
}

function focusCell(address: CellAddress, prefix: string, activate = true): void {
  const rowKey = dataAttribute(prefix, "row");
  const columnKey = dataAttribute(prefix, "column");
  const cell = cellElements(prefix).find(
    (candidate) =>
      candidate.getAttribute(rowKey) === address.row &&
      candidate.getAttribute(columnKey) === address.column,
  );
  const target = cell?.querySelector<HTMLElement>(`[data-${prefix}-focusable="true"]`);
  if (!target) return;
  target.focus();
  // Only text opens on arrival: a menu or a dialog would interrupt the way through the table.
  if (activate && target.getAttribute(`data-${prefix}-activate`) === "true") target.click();
}

function editableTableNavigationDirection(event: {
  key: string;
  shiftKey?: boolean;
}): EditableTableNavigationDirection | null {
  if (event.key === "Tab") return event.shiftKey ? "previous" : "next";
  if (event.key === "ArrowLeft") return "previousInRow";
  if (event.key === "ArrowRight") return "nextInRow";
  if (event.key === "ArrowUp") return "previousInColumn";
  if (event.key === "ArrowDown") return "nextInColumn";
  return null;
}

export function editableTableEditingNavigationDirection(event: {
  key: string;
  shiftKey?: boolean;
}): EditableTableNavigationDirection | null {
  const direction = editableTableNavigationDirection(event);
  return direction === "nextInRow" || direction === "previousInRow" ? null : direction;
}

/** For a cell with several controls: Tab visits each, arrows leave the cell. */
function editableTableArrowDirection(event: {
  key: string;
}): EditableTableNavigationDirection | null {
  return event.key === "Tab" ? null : editableTableNavigationDirection(event);
}

export function editableTableCellProps(prefix: string, row: string, column: string) {
  return {
    [dataAttribute(prefix, "cell")]: "true",
    [dataAttribute(prefix, "row")]: row,
    [dataAttribute(prefix, "column")]: column,
  };
}

export function editableTableControlProps(prefix: string) {
  return {
    [`data-${prefix}-focusable`]: "true",
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      handleEditableTableGridKeyDown(event, prefix, editableTableArrowDirection);
    },
  };
}

export function handleEditableTableGridKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  prefix: string,
  readDirection: DirectionReader = editableTableNavigationDirection,
): boolean {
  const direction = readDirection(event);
  if (!direction) return false;
  const target = navigationTarget(event.currentTarget, direction, prefix);
  if (!target) {
    // At the edge of the table an arrow would otherwise open the menu it is pressed on.
    if (event.key === "Tab" || !cellAddress(event.currentTarget, prefix)) return false;
    event.preventDefault();
    return true;
  }
  event.preventDefault();
  requestAnimationFrame(() => focusCell(target, prefix));
  return true;
}

/**
 * A cell that opens a menu or a dialog: arriving only focuses it, and Enter, Space or typing opens
 * it. While it is open the menu owns every key but Tab.
 */
export function editableTablePopupProps(
  prefix: string,
  { open, onOpen }: { open: boolean; onOpen: () => void },
) {
  return {
    [`data-${prefix}-focusable`]: "true",
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (open && event.key !== "Tab") return;
      if (handleEditableTableGridKeyDown(event, prefix) || open) return;
      const typed = event.key.length === 1 && event.key !== " ";
      if (!typed || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      onOpen();
    },
  };
}

/** The cell is looked up on focus, because saving replaces the control inside it. */
export function editableTableCellFocus(element: HTMLElement, prefix: string): () => void {
  const address = cellAddress(element, prefix);
  return () => {
    if (address) focusCell(address, prefix, false);
  };
}

export async function commitAndNavigateEditableTableCell(
  event: React.KeyboardEvent<HTMLElement>,
  prefix: string,
  commit: () => Promise<boolean>,
): Promise<boolean> {
  const direction = editableTableEditingNavigationDirection(event);
  if (!direction) return false;
  // Correcting one name after another must not stop at the checkbox of each row (H12).
  const target = navigationTarget(event.currentTarget, direction, prefix, true);
  if (!target) return false;
  event.preventDefault();
  if (await commit()) requestAnimationFrame(() => focusCell(target, prefix));
  return true;
}
