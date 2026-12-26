import "./alerts-screen-mocks";
import { act, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockStore = new Map<string, unknown>();
jest.mock("@/lib/offline-cache", () => ({
  readCachedValue: async (key: string) => mockStore.get(key) ?? null,
  writeCachedValue: async (key: string, data: unknown, updatedAt: string) => {
    mockStore.set(key, { data, updatedAt });
  },
}));

import NotificationsScreen from "@/components/alerts-screen";
import { setEventTimeZone } from "@/lib/event-time";
import { mockApiFetch, notification, notifyInboxChanged } from "./alerts-screen-mocks";
import { renderMobile } from "./render";

const item = (id: number, subject: string) =>
  notification(id, subject, { created_at: new Date().toISOString() });

let inbox: ReturnType<typeof item>[];
let failing: boolean;

const refetch = () => act(async () => notifyInboxChanged());

beforeEach(() => {
  mockStore.clear();
  failing = false;
  inbox = [item(1, "Kickoff moved"), item(2, "Lunch is ready")];
  Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
  mockApiFetch.mockImplementation((path: string) => {
    if (!path.startsWith("/api/me/notifications?")) return Promise.resolve({});
    if (failing) return Promise.reject(new Error("offline"));
    return Promise.resolve({ items: inbox, total: inbox.length });
  });
});

it("dates a notification on the event's day, not the phone's (H45, H47)", async () => {
  setEventTimeZone("Pacific/Kiritimati");
  inbox = [notification(1, "Kickoff moved", { created_at: "2026-08-22T12:00:00.000Z" })];
  const screen = await renderMobile(<NotificationsScreen />);
  expect(await screen.findByText("Aug 23")).toBeTruthy();
  setEventTimeZone(null);
});

describe("inbox refetch (H51)", () => {
  it("keeps the rendered notifications when a refetch returns the same page", async () => {
    const screen = await renderMobile(<NotificationsScreen />);
    await waitFor(() => expect(screen.getByText("Kickoff moved")).toBeTruthy());

    await refetch();

    expect(screen.getByText("Kickoff moved")).toBeTruthy();
    expect(screen.getByText("Lunch is ready")).toBeTruthy();
  });

  it("keeps the previous notifications when a refetch fails", async () => {
    const screen = await renderMobile(<NotificationsScreen />);
    await waitFor(() => expect(screen.getByText("Kickoff moved")).toBeTruthy());

    failing = true;
    await refetch();

    expect(screen.getByText("Kickoff moved")).toBeTruthy();
    expect(screen.getByText("Lunch is ready")).toBeTruthy();
  });
});
