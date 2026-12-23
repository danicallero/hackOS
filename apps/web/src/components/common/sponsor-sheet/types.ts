import type { ReactNode } from "react";

/** H71 */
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

interface SheetCellContext {
  writable: boolean;
  grid: string;
  /** The side panel keeps a choice's field frame; a table cell does not. */
  inPanel: boolean;
}

interface SheetDraftContext<D> {
  draft: D;
  patch: (patch: Partial<D>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** "add" focuses the draft's first field again. */
  autoFocusId: string;
  /** Spread on the control of the `name` column, the one the row needs. */
  nameProps: {
    "aria-required": true;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  };
}

export interface SheetColumn<R, D> {
  id: string;
  label: string;
  /** Omitted columns share the rest. */
  width?: string;
  name?: boolean;
  /** As `Column.attribute`. */
  attribute?: (row: R) => unknown;
  cell: (row: R) => ReactNode;
  /** Editable when the record is writable. */
  detail?: (row: R, context: SheetCellContext) => ReactNode;
  draft?: (context: SheetDraftContext<D>) => ReactNode;
}

export interface SheetAdd<D> {
  label: string;
  companies: SheetCompany[];
  empty: (enterpriseId: number) => D;
  ready: (draft: D) => boolean;
  dirty: (draft: D) => boolean;
  /** A throw keeps the draft. */
  create: (draft: D) => Promise<void>;
  errorMessage: string;
  errorTitle: (draft: D) => string;
}
