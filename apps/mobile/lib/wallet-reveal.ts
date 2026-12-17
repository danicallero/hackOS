import { ROUTER_TAB_BAR_VERTICAL_TOP_RESERVE } from "@/lib/router-tabs-inset";

/** Gap between the safe-area top and the floating wallet button (H28). */
export const ACCOUNT_WALLET_BUTTON_GAP = 8;
/** Leading margin of the floating wallet button. */
export const ACCOUNT_WALLET_BUTTON_LEFT = 16;
/** Height of the floating wallet button, the same as a native back button. */
export const ACCOUNT_WALLET_BUTTON_SIZE = 44;

export const WALLET_OPEN_SPRING = { duration: 380, dampingRatio: 1 } as const;
/** A timed close, not a spring: a spring's tail would leave the card sitting on the button. */
export const WALLET_CLOSE_MS = 300;

/** The corner radius of the card while it is nearly as big as the display. */
export const FLIGHT_CORNER_RADIUS = 52;

export type WalletRect = { x: number; y: number; width: number; height: number };

/**
 * The system centres its camera and status indicators about 6 pt closer to the display's edge than
 * the middle of the safe-area inset, so a control centred on the inset sits off their axis.
 */
const SIDE_COLUMN_AXIS_SHIFT = 6;

/**
 * Where the wallet buttons sit. `scrollButtonTop` is inside the Account scroll
 * content (its origin is already below the status bar on iOS through the
 * automatic inset; on Android the content's top padding holds the inset
 * instead, so the button adds it), `buttonTop` is the same spot in screen
 * coordinates for the close button. `walletContentTop` is the inset that keeps
 * wallet content below it.
 */
export function accountWalletChrome(safeAreaTop: number, platform: string) {
  const buttonTop = safeAreaTop + ACCOUNT_WALLET_BUTTON_GAP;
  return {
    buttonTop,
    scrollButtonTop: platform === "ios" ? ACCOUNT_WALLET_BUTTON_GAP : buttonTop,
    walletContentTop: buttonTop + ACCOUNT_WALLET_BUTTON_SIZE,
  };
}

/**
 * How far Account's centered avatar moves down so the ticket button never touches it: nothing
 * while both fit side by side, below the button on a narrow phone or with large text (H28).
 */
export function accountAvatarDrop({
  contentWidth,
  avatarSize,
  buttonWidth,
}: {
  contentWidth: number;
  avatarSize: number;
  buttonWidth: number;
}) {
  const avatarLeft = (contentWidth - avatarSize) / 2;
  return ACCOUNT_WALLET_BUTTON_LEFT + buttonWidth + ACCOUNT_WALLET_BUTTON_GAP <= avatarLeft
    ? 0
    : ACCOUNT_WALLET_BUTTON_SIZE - ACCOUNT_WALLET_BUTTON_GAP;
}

/**
 * Where a native toolbar item sits, which cannot be measured from React.
 * `trailing` is the width of the items between it and the right edge.
 */
export function toolbarWalletRect({
  screenWidth,
  safeAreaTop,
  edge,
  side,
  trailing = 0,
}: {
  screenWidth: number;
  safeAreaTop: number;
  edge: "left" | "right";
  /** The system's reserved column: the item then sits in it, below the camera and indicators. */
  side?: { left: number; right: number };
  trailing?: number;
}): WalletRect {
  const size = ACCOUNT_WALLET_BUTTON_SIZE;
  if (side && (side.left > 0 || side.right > 0)) {
    return {
      x:
        side.right > 0
          ? screenWidth - (side.right - size) / 2 - SIDE_COLUMN_AXIS_SHIFT - size
          : (side.left - size) / 2 - SIDE_COLUMN_AXIS_SHIFT,
      y: ROUTER_TAB_BAR_VERTICAL_TOP_RESERVE,
      width: size,
      height: size,
    };
  }
  return {
    x: edge === "left" ? 16 : screenWidth - 16 - trailing - size,
    y: safeAreaTop - 1,
    width: size,
    height: size,
  };
}

/**
 * The card on its way from the button (`progress` 0) to the whole display (1).
 * The wallet inside keeps its final layout and is only scaled and moved with
 * the card, so nothing reflows during the flight.
 */
export function walletCardFrame(
  progress: number,
  origin: WalletRect,
  screen: { width: number; height: number },
) {
  "worklet";
  const p = Math.min(1, Math.max(0, progress));
  const mix = (from: number, to: number) => from + (to - from) * p;
  const ramp = (from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)));
  const width = mix(origin.width, screen.width);
  const height = mix(origin.height, screen.height);
  const radius = mix(origin.height / 2, FLIGHT_CORNER_RADIUS);
  return {
    card: {
      left: mix(origin.x, 0),
      top: mix(origin.y, 0),
      width,
      height,
      borderRadius: p > 0.995 ? 0 : radius,
    },
    content: {
      left: (width - screen.width) / 2,
      top: (height - screen.height) / 2,
      scale: mix(0.7, 1),
      opacity: ramp(0.1, 0.55),
    },
    /** The card thins out as it reaches the button, which shows through. */
    presence: ramp(0, 0.2),
    /** The dark of the stage, which arrives after the card has left the button. */
    stage: ramp(0.1, 0.5),
    blur: 30 * (1 - ramp(0.2, 0.85)),
  };
}

/** How small the wallet gets as it is pulled down by `distance`. */
export function walletDragScale(distance: number, screenHeight: number) {
  "worklet";
  return 1 - 0.25 * Math.min(1, Math.max(0, (2 * distance) / screenHeight));
}

/** Whether letting go of a pulled-down wallet closes it: pulled far, or flicked. */
export function walletDragDismisses(distance: number, velocity: number) {
  "worklet";
  if (velocity < -100) return false;
  return distance > 120 || (velocity > 600 && distance > 10);
}
