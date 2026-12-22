import "./activities-pane-mocks";
import { act, fireEvent, screen } from "@testing-library/react-native";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: () => {},
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ push: mockPush }),
  useScrollToTop: () => {},
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
// The embedded scanner is covered by activity-scanner.test; here it only proves which activity
// the pane holds and that it is the same instance across a resize.
let mockScannerMounts = 0;
jest.mock("@/components/activity-scanner-screen", () => {
  const ReactLib = require("react");
  const { Text } = require("react-native");
  return {
    ActivityScannerScreen: ({
      activityId,
      embedded,
    }: {
      activityId: number;
      embedded: boolean;
    }) => {
      ReactLib.useEffect(() => {
        mockScannerMounts += 1;
      }, []);
      return ReactLib.createElement(Text, { testID: "scanner-pane" }, `${activityId}:${embedded}`);
    },
  };
});

import { ActivitiesScreen } from "@/components/activities-screen";
import { setWindow } from "./activities-pane-mocks";
import { renderMobile } from "./render";

beforeEach(() => {
  mockPush.mockClear();
  mockScannerMounts = 0;
});

describe("activities list and scanner pane (H22, H55)", () => {
  it("shows the list with an empty scanner pane in a wide window", async () => {
    await renderMobile(<ActivitiesScreen />);
    expect(await screen.findByText("Charla Grafana")).toBeTruthy();
    expect(screen.queryByTestId("scanner-pane")).toBeNull();
    expect(screen.getByLabelText(/No activity selected/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Charla Grafana"));
    expect(screen.queryByLabelText(/No activity selected/)).toBeNull();
  });

  it("opens the selected activity's scanner beside the list without navigating", async () => {
    await renderMobile(<ActivitiesScreen />);
    await fireEvent.press(await screen.findByText("Charla Grafana"));
    expect(screen.getByTestId("scanner-pane").props.children).toBe("2:true");
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Cena Sábado"));
    expect(screen.getByTestId("scanner-pane").props.children).toBe("1:true");
    expect(screen.getByRole("button", { name: /Cena Sábado/, selected: true })).toBeTruthy();
  });

  it("selects the activity a route names", async () => {
    await renderMobile(<ActivitiesScreen deepLink={{ id: 2, nonce: "a" }} />);
    expect(await screen.findByTestId("scanner-pane")).toHaveTextContent?.("2:true");
    expect(screen.getByTestId("scanner-pane").props.children).toBe("2:true");
  });

  it("pushes the scanner route in a compact window", async () => {
    setWindow(390, 844);
    await renderMobile(<ActivitiesScreen />);
    await fireEvent.press(await screen.findByText("Charla Grafana"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/activities/[id]", params: { id: "2" } });
    expect(screen.queryByTestId("scanner-pane")).toBeNull();
  });

  it("keeps the selection and the scanner instance across a resize, and across compact", async () => {
    await renderMobile(<ActivitiesScreen />);
    await fireEvent.press(await screen.findByText("Charla Grafana"));
    await act(async () => setWindow(1366, 1032));
    expect(screen.getByTestId("scanner-pane").props.children).toBe("2:true");
    expect(mockScannerMounts).toBe(1);
    await act(async () => setWindow(390, 844));
    expect(screen.queryByTestId("scanner-pane")).toBeNull();
    await act(async () => setWindow(1180, 820));
    expect(screen.getByTestId("scanner-pane").props.children).toBe("2:true");
  });
});
