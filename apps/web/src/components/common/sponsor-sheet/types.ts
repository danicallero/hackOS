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
  cell: (row: R, context: SheetCellContext) => ReactNode;
  /** The row's detail view, where the table shows a shortened value. */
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
  insertLabel: (company: string) => string;
}

export interface SheetSelection<R> {
  ids: Set<string>;
  onChange: (ids: Set<string>) => void;
  selectable: (row: R) => boolean;
  rowLabel: (row: R) => string;
  allLabel: string;
}
