import type { ReactNode } from "react";
import { View } from "react-native";
import { PeopleFinderPane } from "@/components/people-finder-pane";
import type { PaneBarButton, PaneBarMenu } from "@/lib/pane-header-items";
import type { ScannerPerson } from "@/lib/scanner-types";

export interface PanePeopleStackProps {
  enabled: boolean;
  open: boolean;
  onClose: () => void;
  onSelect: (person: ScannerPerson) => void;
  backLabel: string;
  requireBadge?: boolean;
  rootTitle?: string;
  rootHeaderRight?: Array<PaneBarButton | PaneBarMenu>;
  children: ReactNode;
}

export const NATIVE_PANE_STACK = false;

/** H22-H26, H55: the pane under the finder stays mounted. */
export function PanePeopleStack({
  backLabel,
  children,
  enabled,
  onClose,
  onSelect,
  open,
  requireBadge,
}: PanePeopleStackProps) {
  return (
    <View style={{ flex: 1 }}>
      {children}
      {enabled ? (
        <PeopleFinderPane
          backLabel={backLabel}
          onClose={onClose}
          onSelect={onSelect}
          open={open}
          requireBadge={requireBadge}
        />
      ) : null}
    </View>
  );
}
