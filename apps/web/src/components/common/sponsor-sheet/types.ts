import type { ReactNode } from "react";

/** One company's record in a planning sheet (H71). */
export interface SheetRow {
  id: number;
  enterpriseId: number;
  enterpriseName?: string | null;
}

export interface SheetDraft {
  enterpriseId: number;
}

export interface SheetCompany {
  id: number;
  name: string;
}

export interface SheetCellContext {
  writable: boolean;
  /** Keyboard-navigation prefix for the inline editors. */
  grid: string;
  /** The record's side panel, where a choice keeps its field frame; a table cell does not. */
  inPanel: boolean;
}

export interface SheetDraftContext<D> {
  draft: D;
  patch: (patch: Partial<D>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** For the draft's first field, which "add" focuses again. */
  autoFocusId: string;
}

export interface SheetColumn<R, D> {
  id: string;
  label: string;
  /** Desktop column width utility; omitted columns share the rest. */
  width?: string;
  /** The record's own name, which leads its row. */
  name?: boolean;
  /** As `Column.attribute`: the value that hides the column when every row shares it. */
  attribute?: (row: R) => unknown;
  /** The list's read-only value. */
  cell: (row: R) => ReactNode;
  /** The value in the record's detail, editable there when the record is writable. */
  detail?: (row: R, context: SheetCellContext) => ReactNode;
  draft?: (context: SheetDraftContext<D>) => ReactNode;
}

export interface SheetAdd<D> {
  label: string;
  /** Companies the viewer may add rows for. */
  companies: SheetCompany[];
  empty: (enterpriseId: number) => D;
  ready: (draft: D) => boolean;
  dirty: (draft: D) => boolean;
  /** Creates the record and reloads; a throw keeps the draft. */
  create: (draft: D) => Promise<void>;
  errorMessage: string;
  errorTitle: (draft: D) => string;
}
