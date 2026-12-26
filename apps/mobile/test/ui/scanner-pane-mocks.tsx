import { act } from "@testing-library/react-native";
import { Dimensions } from "react-native";

/** H22, H55: shared by the scanner pane suites. Import it before the screen. */
jest.mock("@/components/system-blur", () => ({ SystemBlur: () => null }));
jest.mock("@/components/filter-menu", () => ({ FilterMenu: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: async () => ({ byRole: [] }) }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { useLocale: () => ({ t }) };
});
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: { id: 1 } }) }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
}));
jest.mock("@/lib/server-events", () => ({
  startLogisticsEventStream: () => () => {},
  subscribeToServerEvent: () => () => {},
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));

const initialWindow = Dimensions.get("window");
const initialScreen = Dimensions.get("screen");

export async function setWindow(width: number, height: number) {
  await act(async () => {
    Dimensions.set({
      window: { ...initialWindow, width, height },
      screen: { ...initialScreen, width, height },
    });
  });
}

afterEach(async () => {
  await act(async () => {
    Dimensions.set({ window: initialWindow, screen: initialScreen });
  });
});
