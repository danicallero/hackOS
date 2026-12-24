import "./scanner-pane-mocks";
import { fireEvent, screen } from "@testing-library/react-native";

const mockScreenOptions = jest.fn();
jest.mock("expo-router", () => ({
  usePathname: () => "/scan",
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: jest.fn(), setParams: jest.fn() }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("expo-router/stack", () => ({
  Stack: {
    Screen: (props: { options: unknown }) => {
      mockScreenOptions(props.options);
      return null;
    },
    Toolbar: Object.assign(() => null, { View: () => null }),
  },
}));
// The iOS build mounts the pane as a native stack with its own bar; jest renders the same
// contract: the pane's title and trailing items come from the host, as props of the pane.
jest.mock("@/components/pane-people-stack", () => ({
  PanePeopleStack: (props: {
    children: unknown;
    enabled: boolean;
    rootTitle: string;
    rootHeaderRight: Array<{ type: string; label: string; onPress?: () => void }>;
  }) => {
    const { View, Text } = require("react-native");
    return props.enabled ? (
      <View>
        <Text>{`pane-bar:${props.rootTitle}`}</Text>
        {props.rootHeaderRight.map((item) => (
          <Text key={item.type} onPress={item.onPress}>{`bar-item:${item.type}`}</Text>
        ))}
        {props.children}
      </View>
    ) : (
      props.children
    );
  },
}));
jest.mock("@/components/pane-native-stack", () => ({
  ...jest.requireActual("@/components/pane-native-stack"),
  NATIVE_PANE_STACK: true,
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => true,
}));
jest.mock("@/components/QrCamera", () => ({ QrCamera: () => null }));
jest.mock("@/components/person-operations-screen", () => ({ PersonOperationsScreen: () => null }));
jest.mock("@/components/scanner-transaction-status", () => ({
  ScannerQueueStatus: (props: { triggerless?: boolean; open?: boolean }) => {
    const { Text } = require("react-native");
    return <Text>{`queue-sheet:triggerless=${props.triggerless}:open=${props.open}`}</Text>;
  },
}));
jest.mock("@/lib/scanner-db", () => ({ listScannerPeople: async () => [] }));
jest.mock("@/lib/use-scanner", () => ({
  useScannerSync: () => ({ lastSync: null, serverSnapshot: { people: [] }, queue: [] }),
}));

import { GeneralScannerScreen } from "@/components/general-scanner-screen";
import { renderMobile } from "./render";
import { setWindow } from "./scanner-pane-mocks";

afterEach(() => {
  mockScreenOptions.mockClear();
});

describe("scanner native pane stack (H22, H55)", () => {
  it("hides the route header in two panes so no native bar covers the pane chrome", async () => {
    await setWindow(1180, 820);
    await renderMobile(<GeneralScannerScreen />);

    expect(mockScreenOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ headerShown: false }),
    );
    // The pane's own bar owns the title and the sync status; the route's toolbar does not.
    expect(screen.getByText("pane-bar:tabScan")).toBeTruthy();
    // Real bar items (a menu and a button), never custom RN views; the button opens the sheet.
    expect(screen.getByText("bar-item:menu")).toBeTruthy();
    expect(screen.getByText("queue-sheet:triggerless=true:open=false")).toBeTruthy();
    await fireEvent.press(screen.getByText("bar-item:button"));
    expect(screen.getByText("queue-sheet:triggerless=true:open=true")).toBeTruthy();
  });

  it("keeps the route header in a compact window", async () => {
    await setWindow(390, 844);
    await renderMobile(<GeneralScannerScreen />);

    expect(mockScreenOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ headerShown: true }),
    );
    expect(screen.queryByText("pane-bar:tabScan")).toBeNull();
  });
});
