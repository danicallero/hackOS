import {
  accountWalletChrome,
  toolbarWalletRect,
  walletCardFrame,
  walletDragDismisses,
  walletDragScale,
} from "./wallet-reveal";

const origin = { x: 16, y: 60, width: 44, height: 44 };
const screen = { width: 400, height: 800 };

describe("walletCardFrame (H28)", () => {
  it("starts in the button's place, invisible and not yet dark", () => {
    const frame = walletCardFrame(0, origin, screen);
    expect(frame.card).toEqual({ left: 16, top: 60, width: 44, height: 44, borderRadius: 22 });
    expect(frame.presence).toBe(0);
    expect(frame.stage).toBe(0);
    expect(frame.content.opacity).toBe(0);
  });

  it("ends as the whole display with the wallet at rest", () => {
    const frame = walletCardFrame(1, origin, screen);
    expect(frame.card).toEqual({ left: 0, top: 0, width: 400, height: 800, borderRadius: 0 });
    expect(frame.content).toEqual({ left: 0, top: 0, scale: 1, opacity: 1 });
    expect(frame.presence).toBe(1);
    expect(frame.stage).toBe(1);
    expect(frame.blur).toBe(0);
  });
});

describe("wallet button placement (H28)", () => {
  it("puts the floating button and the content below the safe area", () => {
    expect(accountWalletChrome(50, "ios")).toEqual({
      buttonTop: 58,
      scrollButtonTop: 8,
      walletContentTop: 102,
    });
    expect(accountWalletChrome(50, "android").scrollButtonTop).toBe(58);
  });

  it("places a toolbar item from the edge it hangs on", () => {
    const place = { screenWidth: 400, safeAreaTop: 50 };
    expect(toolbarWalletRect({ ...place, edge: "left" }).x).toBe(16);
    expect(toolbarWalletRect({ ...place, edge: "right", trailing: 100 }).x).toBe(240);
  });

  it("puts the item on the indicators' axis, below them, in a Duo side column (H4)", () => {
    const place = { screenWidth: 400, safeAreaTop: 50, edge: "left" as const };
    expect(toolbarWalletRect({ ...place, side: { left: 0, right: 84 } })).toEqual({
      x: 400 - 20 - 6 - 44,
      y: 176,
      width: 44,
      height: 44,
    });
    expect(toolbarWalletRect({ ...place, side: { left: 84, right: 0 } }).x).toBe(14);
  });
});

describe("pulling the wallet down (H28)", () => {
  it("shrinks it with the pull, down to three quarters", () => {
    expect(walletDragScale(0, 800)).toBe(1);
    expect(walletDragScale(-50, 800)).toBe(1);
    expect(walletDragScale(800, 800)).toBe(0.75);
  });

  it("closes after a long pull or a flick, not when pushed back up", () => {
    expect(walletDragDismisses(150, 0)).toBe(true);
    expect(walletDragDismisses(40, 900)).toBe(true);
    expect(walletDragDismisses(60, 100)).toBe(false);
    expect(walletDragDismisses(150, -300)).toBe(false);
  });
});
