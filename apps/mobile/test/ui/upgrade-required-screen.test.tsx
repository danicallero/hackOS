import { fireEvent, screen } from "@testing-library/react-native";
import { Alert, Linking } from "react-native";

import { UpgradeRequiredScreen } from "@/components/upgrade-required-screen";
import { renderMobile } from "./render";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/api-mode", () => ({
  useApiMode: () => ({ mode: "production", setMode: jest.fn() }),
}));

describe("UpgradeRequiredScreen (#999)", () => {
  it("blocks the app and sends the user to the store", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await renderMobile(<UpgradeRequiredScreen />);
    expect(screen.getByText("upgradeRequiredTitle")).toBeTruthy();
    fireEvent.press(screen.getByTestId("upgrade-required-action"));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^(itms-apps|market|https):/));
  });

  it("lets the environment be changed from the version label, the only thing reachable here", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await renderMobile(<UpgradeRequiredScreen />);
    const version = screen.getByTestId("upgrade-required-version");
    for (let tap = 0; tap < 6; tap += 1) fireEvent.press(version);
    expect(alertSpy).not.toHaveBeenCalled();
    fireEvent.press(version);
    expect(alertSpy).toHaveBeenCalledWith("apiModeTitle", expect.any(String), expect.any(Array));
  });
});
