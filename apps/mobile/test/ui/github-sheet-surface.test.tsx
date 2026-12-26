import { Platform } from "react-native";
import { renderMobile } from "./render";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "1" }),
  useNavigation: () => ({ setOptions: () => {} }),
  useRouter: () => ({ back: () => {} }),
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/components/header-actions", () => ({ HeaderActions: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: () => new Promise(() => {}) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
const mockBackdrop = jest.fn(() => null);
jest.mock("@/components/project-ui", () => ({
  ProjectBackdrop: () => mockBackdrop(),
  WashInk: ({ children }: { children: unknown }) => children,
}));

import { ProjectGithubScreen } from "@/components/project-github-screen";

it.each([
  ["android", false],
  ["ios", true],
] as const)("washes the repository sheet only under a clear bar: %s (H18, #1948)", async (os, washed) => {
  mockBackdrop.mockClear();
  jest.replaceProperty(Platform, "OS", os);
  await renderMobile(<ProjectGithubScreen />);
  expect(mockBackdrop.mock.calls.length > 0).toBe(washed);
});
