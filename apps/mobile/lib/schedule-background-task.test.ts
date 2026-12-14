/** H23: periodic background refresh of the offline agenda, for activity scanners only (H8). */
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { renderHook } from "@testing-library/react-native";

jest.mock("expo-background-task", () => ({
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  registerTaskAsync: jest.fn(async () => undefined),
  unregisterTaskAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-task-manager", () => ({ defineTask: jest.fn() }));
jest.mock("./api-mode", () => ({ restoreApiMode: jest.fn(async () => undefined) }));
jest.mock("./schedule", () => ({ refreshScheduleCache: jest.fn() }));

import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { restoreApiMode } from "./api-mode";
import { refreshScheduleCache } from "./schedule";
import { SCHEDULE_REFRESH_TASK, useScheduleBackgroundRefresh } from "./schedule-background-task";
import type { Me } from "./types";

const [taskName, task] = (TaskManager.defineTask as jest.Mock).mock.calls[0];
const register = BackgroundTask.registerTaskAsync as jest.Mock;
const unregister = BackgroundTask.unregisterTaskAsync as jest.Mock;
const refresh = refreshScheduleCache as jest.Mock;

const scanner = { capabilities: [CAPABILITIES.ACTIVITY_SCAN] } as unknown as Me;
const attendee = { capabilities: [] } as unknown as Me;
const session = { me: scanner, loading: false, error: null, viewedEdition: null };

async function mount(state: Parameters<typeof useScheduleBackgroundRefresh>[0]) {
  await renderHook(() => useScheduleBackgroundRefresh(state));
  await new Promise((resolve) => setImmediate(resolve));
}

describe("periodic schedule refresh (H23)", () => {
  beforeEach(() => {
    register.mockClear();
    unregister.mockClear();
  });

  it("applies the API endpoint, then refreshes and reports the outcome", async () => {
    expect(taskName).toBe(SCHEDULE_REFRESH_TASK);
    refresh.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(task()).resolves.toBe(BackgroundTask.BackgroundTaskResult.Success);
    await expect(task()).resolves.toBe(BackgroundTask.BackgroundTaskResult.Failed);
    expect((restoreApiMode as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      refresh.mock.invocationCallOrder[0],
    );
  });

  it("registers activity scanners at the minimum interval", async () => {
    await mount(session);

    expect(register).toHaveBeenCalledWith(SCHEDULE_REFRESH_TASK, { minimumInterval: 15 });
    expect(unregister).not.toHaveBeenCalled();
  });

  it.each([
    ["an account without the capability", { ...session, me: attendee }],
    ["a signed-out device", { ...session, me: null }],
  ])("unregisters %s", async (_name, state) => {
    await mount(state);

    expect(unregister).toHaveBeenCalledWith(SCHEDULE_REFRESH_TASK);
    expect(register).not.toHaveBeenCalled();
  });

  it.each([
    ["the session is loading", { ...session, me: null, loading: true }],
    ["the session could not be confirmed", { ...session, me: null, error: new Error("offline") }],
    ["another edition is viewed", { ...session, me: attendee, viewedEdition: "2025" }],
  ])("leaves the registration alone while %s", async (_name, state) => {
    await mount(state);

    expect(register).not.toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
  });
});
