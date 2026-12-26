import { screen } from "@testing-library/react-native";

const mockApiFetch = jest.fn();

jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
  useScrollToTop: () => {},
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/announcement-form-modal", () => ({
  AnnouncementFormModal: () => null,
  announcementToForm: jest.fn(),
}));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: { id: 1 } }) }));
jest.mock("@/lib/offline-cache", () => ({
  readCachedValue: async () => null,
  writeCachedValue: async () => undefined,
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));

import { ManageAnnouncementsView } from "@/components/announcement-manage-view";
import { setEventTimeZone } from "@/lib/event-time";
import { renderMobile } from "./render";

const announcement = {
  id: 4,
  title: "Lunch is ready",
  body: "In the main hall",
  created_at: "2026-08-22T12:00:00.000Z",
  publish_at: null,
  expires_at: null,
};

beforeEach(() => {
  mockApiFetch.mockReset().mockResolvedValue({ items: [announcement], total: 1 });
});
afterEach(() => setEventTimeZone(null));

it("dates an announcement on the event's day, not the phone's (H45, H47)", async () => {
  setEventTimeZone("Pacific/Kiritimati");
  await renderMobile(<ManageAnnouncementsView />);
  expect(await screen.findByText("Aug 23")).toBeTruthy();
});
