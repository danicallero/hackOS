import type { SymbolViewProps } from "@/components/symbol";

export interface FilterMenuProps {
  items: Array<{
    /** `FILTER_ALL` for the row that takes the others off. */
    id: string;
    label: string;
    icon?: SymbolViewProps["name"];
    selected: boolean;
    section?: string;
    choice?: boolean;
    submenu?: string;
    /** Symbol of the submenu row; it becomes a checkmark while any row of the submenu is selected. */
    submenuIcon?: SymbolViewProps["name"];
    marksSelection?: boolean;
    /** Picking this row dismisses the menu; by default it stays open for further toggles. */
    closes?: boolean;
  }>;
  accessibilityLabel: string;
  active: boolean;
  onSelect: (id: string) => void;
}
