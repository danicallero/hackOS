import { Dimensions } from "react-native";
import type { ScannerActivity } from "@/lib/scanner-types";

/** H22, H55: shared by the activities pane suites. Import it before the screen. */
export const mockListActivities = jest.fn();

jest.mock("@expo/ui/community/menu", () => ({
  MenuView: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy(
    {},
    { get: (_target, key) => (key === "transparent" ? "transparent" : "#808080") },
  ),
  fixedTitle: { light: "#000000", dark: "#ffffff" },
}));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/theme/fold-region", () => ({ useBookCrease: () => null }));
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, apiFetch: jest.fn() }));
jest.mock("@/lib/scanner-db", () => ({ listScannerActivities: () => mockListActivities() }));
jest.mock("@/lib/use-scanner", () => ({
  useScannerSync: () => ({
    autoRetryPaused: false,
    error: null,
    lastSync: null,
    serverSnapshot: null,
    sync: jest.fn().mockResolvedValue(undefined),
    syncing: false,
  }),
  isSyncConflict: () => false,
}));

const base = { primaryLanguage: "es", nameI18n: {}, descriptionI18n: {}, startsAt: null } as const;
const ACTIVITIES: ScannerActivity[] = [
  { id: 1, name: "Cena Sábado", category: "meal", requiresScan: true, ...base },
  { id: 2, name: "Charla Grafana", category: "talk", requiresScan: true, ...base },
];

export function setWindow(width: number, height: number, fontScale = 1) {
  const metrics = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: metrics, screen: metrics });
}

beforeEach(() => {
  mockListActivities.mockResolvedValue(ACTIVITIES);
  setWindow(1180, 820);
});
afterEach(() => setWindow(390, 844));
