import * as Haptics from "expo-haptics";

import { haptic, pressWithHaptic, withSystemHaptic } from "./haptics";

jest.mock("expo-haptics", () => ({
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Rigid: "rigid", Soft: "soft" },
  NotificationFeedbackType: { Error: "error", Success: "success", Warning: "warning" },
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
}));

describe("mobile haptics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_OS;
  });

  it.each([
    ["selection", "selectionAsync"],
    ["light", "impactAsync"],
    ["medium", "impactAsync"],
    ["rigid", "impactAsync"],
    ["soft", "impactAsync"],
    ["success", "notificationAsync"],
    ["warning", "notificationAsync"],
    ["error", "notificationAsync"],
  ] as const)("maps %s to Expo Haptics", async (intent, method) => {
    await haptic(intent);

    const calls = {
      impactAsync: Haptics.impactAsync,
      notificationAsync: Haptics.notificationAsync,
      selectionAsync: Haptics.selectionAsync,
    };
    expect(jest.mocked(calls[method]).mock.calls).toEqual([intent === "selection" ? [] : [intent]]);
  });

  it("does not reject when the native haptics module fails", async () => {
    (Haptics.selectionAsync as jest.Mock).mockRejectedValueOnce(new Error("unsupported"));

    await expect(haptic("selection")).resolves.toBeUndefined();
  });

  it("gives one haptic for a press whose action plays its own (H55, #1974)", () => {
    pressWithHaptic("light", () => void haptic("success"));

    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("gives the control's haptic when its action plays none", () => {
    pressWithHaptic("light", () => {});

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("leaves a system control to its own haptic, and only while it runs", () => {
    withSystemHaptic(() => void haptic("selection"));
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();

    expect(() =>
      withSystemHaptic(() => {
        throw new Error("failed");
      }),
    ).toThrow("failed");
    void haptic("selection");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });
});
