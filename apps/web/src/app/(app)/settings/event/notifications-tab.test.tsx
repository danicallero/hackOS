import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { getQueueSettings, updateQueueSettings } from "@/lib/queue";
import { toast } from "@/lib/toast";
import { NotificationsTab } from "./notifications-tab";
import { sectionHarness } from "./notifications-test-harness";

// H34, H38, H45, H51: reminders and judging alerts share the Notifications
// section's one save, each gated by its own capability (H8, R011).

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), put: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
let caps = new Set<string>();
vi.mock("@/lib/session", () => ({ useCan: (cap: string) => caps.has(cap) }));
vi.mock("@/lib/queue", () => ({ getQueueSettings: vi.fn(), updateQueueSettings: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => import("./notifications-test-harness"));

const settings = (over: Record<string, unknown> = {}) => ({
  scheduleRemindersEnabled: true,
  scheduleReminderLeadMinutes: 15,
  defaultScheduleReminderLeadMinutes: 15,
  scheduleReminderLeadCustom: false,
  ...over,
});

const queueSettings = {
  id: 1,
  handoff_buffer_minutes: 5,
  schedule_start_at: null,
  schedule_end_at: null,
  pre_call_notification_eta_minutes: 10,
  called_too_long_threshold_minutes: 10,
  requeue_prompt_default: "ask" as const,
};

const section = sectionHarness((onDirtyChange) => (
  <NotificationsTab onDirtyChange={onDirtyChange} />
));
const { render, button } = section;

const lastPutBody = () => vi.mocked(api.put).mock.calls.at(-1)?.[1] as Record<string, unknown>;

beforeEach(() => {
  section.mount();
  caps = new Set(["event:manage"]);
  vi.mocked(getQueueSettings).mockResolvedValue(queueSettings);
  vi.mocked(updateQueueSettings).mockImplementation(async (body) => ({
    ...queueSettings,
    pre_call_notification_eta_minutes: body.preCallNotificationEtaMinutes ?? 10,
    called_too_long_threshold_minutes: body.calledTooLongThresholdMinutes ?? 10,
  }));
  vi.mocked(api.get).mockImplementation((path: string) =>
    path === "/api/notifications/automation" ? Promise.resolve(settings()) : new Promise(() => {}),
  );
  vi.mocked(api.put).mockImplementation((_path: string, body: unknown) => {
    const b = body as { scheduleRemindersEnabled: boolean; scheduleReminderLeadMinutes?: number };
    return Promise.resolve(
      settings({
        scheduleRemindersEnabled: b.scheduleRemindersEnabled,
        scheduleReminderLeadMinutes: b.scheduleReminderLeadMinutes ?? 15,
        scheduleReminderLeadCustom: (b.scheduleReminderLeadMinutes ?? 15) !== 15,
      }),
    );
  });
});

afterEach(() => {
  section.unmount();
  vi.mocked(api.put).mockReset();
  vi.mocked(api.get).mockReset();
  vi.mocked(updateQueueSettings).mockReset();
});

describe("NotificationsTab", () => {
  it("starts saved with the switch on and the default lead", async () => {
    await render();
    const input = section.container.querySelector<HTMLInputElement>("#schedule-reminder-lead");
    expect(input?.value).toBe("15");
    expect(section.container.textContent).not.toContain("liveActivitiesLeadReset");
    expect(section.container.querySelector("[data-contextual-save-bar]")).toBeNull();
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("edits the lead, validates its range inline, saves once and resets", async () => {
    const user = userEvent.setup();
    await render();
    const input = section.container.querySelector<HTMLInputElement>("#schedule-reminder-lead");

    await act(async () => user.clear(input as HTMLInputElement));
    await act(async () => user.type(input as HTMLInputElement, "0"));
    expect(input?.getAttribute("aria-invalid")).toBe("true");
    expect(section.container.textContent).toContain("timingRangeError");
    expect(button("saveChanges").disabled).toBe(true);

    await act(async () => user.clear(input as HTMLInputElement));
    await act(async () => user.type(input as HTMLInputElement, "30"));
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(true);
    await act(async () => user.click(button("saveChanges")));
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith("/api/notifications/automation", {
      scheduleRemindersEnabled: true,
      scheduleReminderLeadMinutes: 30,
    });
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);

    await act(async () => user.click(button("liveActivitiesLeadReset")));
    expect(input?.value).toBe("15");
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody().scheduleReminderLeadMinutes).toBe(15);
  });

  it("switches the reminders off, hides the lead and saves the switch", async () => {
    const user = userEvent.setup();
    await render();
    await act(async () =>
      user.click(section.container.querySelector("#schedule-reminders-enabled") as Element),
    );
    expect(section.container.querySelector("#schedule-reminder-lead")).toBeNull();
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody()).toEqual({
      scheduleRemindersEnabled: false,
      scheduleReminderLeadMinutes: 15,
    });
  });

  it("shows a retryable error when the settings cannot load", async () => {
    const user = userEvent.setup();
    vi.mocked(api.get).mockRejectedValueOnce(new Error("down"));
    await render();
    expect(section.container.textContent).toContain("couldNotLoadNotificationSettings");
    await act(async () => user.click(button("retry")));
    expect(section.container.querySelector("#schedule-reminder-lead")).not.toBeNull();
  });
});

describe("judging alerts", () => {
  const field = (id: string) => section.container.querySelector<HTMLInputElement>(`#${id}`);

  const retype = async (id: string, value: string) => {
    const input = field(id) as HTMLInputElement;
    await act(async () => userEvent.clear(input));
    await act(async () => userEvent.type(input, value));
  };

  it("shows only the judging alerts to a queue administrator and saves both minutes", async () => {
    caps = new Set(["queue:admin"]);
    await render();
    expect(api.get).not.toHaveBeenCalled();
    expect(section.container.querySelector("#schedule-reminders-enabled")).toBeNull();
    expect(field("judging-pre-call")?.value).toBe("10");

    await retype("judging-pre-call", "20");
    await retype("judging-called-too-long", "25");
    await act(async () => userEvent.click(button("saveChanges")));
    expect(updateQueueSettings).toHaveBeenCalledWith({
      preCallNotificationEtaMinutes: 20,
      calledTooLongThresholdMinutes: 25,
    });
  });

  it("blocks an out-of-range value", async () => {
    caps = new Set(["queue:admin"]);
    await render();
    await retype("judging-called-too-long", "0");
    expect(section.container.textContent).toContain("timingRangeError");
    expect(button("saveChanges").disabled).toBe(true);
  });

  it("writes only the edited parts and keeps the one that failed unsaved", async () => {
    caps = new Set(["event:manage", "queue:admin"]);
    vi.mocked(updateQueueSettings).mockRejectedValue(new Error("boom"));
    await render();
    await act(async () =>
      userEvent.click(section.container.querySelector("#schedule-reminders-enabled") as Element),
    );
    await retype("judging-pre-call", "20");
    await act(async () => userEvent.click(button("saveChanges")));
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(updateQueueSettings).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("couldNotSaveJudgingAlerts", "judgingAlertsTitle");
    expect(section.container.querySelector("[data-contextual-save-bar]")).not.toBeNull();
    expect(field("judging-pre-call")?.value).toBe("20");
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(true);

    vi.mocked(updateQueueSettings).mockResolvedValue({
      ...queueSettings,
      pre_call_notification_eta_minutes: 20,
    });
    await act(async () => userEvent.click(button("saveChanges")));
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});

it("reuses the settled read across a screen remount (#1503)", async () => {
  await render();
  await section.remount();
  expect(vi.mocked(api.get)).toHaveBeenCalledTimes(2);
});
