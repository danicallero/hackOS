import type { RefObject } from "react";
import type { View } from "react-native";
import type { WalletRect } from "@/lib/wallet-reveal";
import FoldRegion from "@/modules/fold-region";

/**
 * A native navigation-bar item has no view to measure, so it is found by its accessibility label.
 * The answer is only true now: neighbours arriving, a rotation or a fold all move the target.
 */
export function measureTarget(
  anchor: RefObject<View | null>,
  barItemLabel: string,
  found: (frame: WalletRect) => void,
) {
  const report = (frame: WalletRect | null) => {
    if (frame?.width && frame.height) found(frame);
  };
  if (anchor.current) {
    anchor.current.measureInWindow((x, y, width, height) => report({ x, y, width, height }));
  } else {
    void FoldRegion?.barItemFrame?.(barItemLabel)
      .then(report)
      .catch(() => undefined);
  }
}

export function sameRect(a: WalletRect | null, b: WalletRect | null) {
  return a?.x === b?.x && a?.y === b?.y && a?.width === b?.width && a?.height === b?.height;
}
