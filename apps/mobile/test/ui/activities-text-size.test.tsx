import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { mockListActivities, setWindow } from "./activities-pane-mocks";
import { renderMobile } from "./render";

jest.mock("expo-router", () => ({
  useFocusEffect: () => {},
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ push: jest.fn() }),
  useScrollToTop: () => {},
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/activity-scanner-screen", () => ({ ActivityScannerScreen: () => null }));

import { ActivitiesScreen } from "@/components/activities-screen";

const NAME = "Comida del sábado";

type Node = ReturnType<typeof screen.getByText>;

/** The layout of every box around `node`, up to its row. */
function boxes(node: Node) {
  const found = [];
  for (let at = node.parent; at && at.props.accessibilityRole !== "button"; at = at.parent)
    found.push(StyleSheet.flatten(at.props.style) ?? {});
  return found;
}

describe("Activities rows at each text size (H25, H55, #1914)", () => {
  beforeEach(() => {
    mockListActivities.mockResolvedValue([
      {
        id: 1,
        name: NAME,
        category: "meal",
        requiresScan: true,
        primaryLanguage: "es",
        nameI18n: {},
        descriptionI18n: {},
        startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
    ]);
  });

  it.each([
    ["iPhone", 390, 844],
    ["iPad", 1376, 1032],
  ])("gives the name the whole row at AX5 on %s", async (_device, width, height) => {
    setWindow(width, height, 3.571);
    await renderMobile(<ActivitiesScreen />);
    const name = await screen.findByText(NAME);

    expect(name.props.numberOfLines).toBeUndefined();
    expect(boxes(name).some((box) => box.flexDirection === "row")).toBe(false);
    expect(StyleSheet.flatten(screen.getByRole("button", { name: /Comida/ }).props.style)).toEqual(
      expect.objectContaining({ flexDirection: "column" }),
    );
  });

  it("lets the time move to its own line instead of cutting it, at any size", async () => {
    for (const fontScale of [1, 1.353, 3.571]) {
      setWindow(390, 844, fontScale);
      const view = await renderMobile(<ActivitiesScreen />);
      const time = await screen.findByText(/\d{2}:\d{2}/);
      expect(time.props.numberOfLines).toBeUndefined();
      expect(boxes(time)[0].flexWrap).toBe("wrap");
      await view.unmount();
    }
  });

  it("keeps the icon, the name, the badge and the chevron on one line at the standard size", async () => {
    setWindow(390, 844);
    await renderMobile(<ActivitiesScreen />);
    const name = await screen.findByText(NAME);

    expect(name.props.numberOfLines).toBe(1);
    expect(boxes(name).some((box) => box.flexDirection === "row")).toBe(true);
  });
});
