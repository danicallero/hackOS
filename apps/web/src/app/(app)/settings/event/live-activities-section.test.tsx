import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { NotificationsTab } from "./notifications-tab";
import { sectionHarness } from "./notifications-test-harness";

// #966: the Live Activities part of Notifications — priority is list order, every kind is
// sent exactly once, and all edits share the section's one save (R011).

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), put: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/session", () => ({ useCan: (cap: string) => cap === "event:manage" }));
vi.mock("@/lib/i18n", () => import("./notifications-test-harness"));

const KINDS = ["activity", "attendee_activity", "queue", "accreditation", "deadline"];

function settings() {
  return {
    maxConcurrent: 2,
    leadMinutes: 15,
    defaultLeadMinutes: 15,
    leadMinutesCustom: false,
    timings: {
      deadlineLead: { value: 180, default: 180, custom: false },
      deadlineClosing: { value: 15, default: 15, custom: false },
      accreditationLead: { value: 60, default: 60, custom: false },
      accreditationTail: { value: 60, default: 60, custom: false },
    },
    roles,
    kinds: KINDS.map((kind, priority) => ({
      kind,
      enabled: true,
      priority,
      roleIds: kind === "activity" ? [1] : kind === "accreditation" ? [2, 1] : [],
      requiredCapability: kind === "activity" ? "meals:scan" : null,
    })),
  };
}

const roles = [
  { id: 1, name: "Staff" },
  { id: 2, name: "Participants" },
];

const section = sectionHarness((onDirtyChange) => (
  <NotificationsTab onDirtyChange={onDirtyChange} />
));
const { render, button } = section;

function rowButton(name: string): HTMLButtonElement {
  const match = [
    ...section.container.querySelectorAll<HTMLButtonElement>("li button[aria-expanded]"),
  ].find((b) => b.querySelector("span span")?.textContent === name);
  if (!match) throw new Error(`no row "${name}"`);
  return match;
}

const rowNames = () =>
  [...section.container.querySelectorAll("li button[aria-expanded]")].map(
    (b) => b.querySelector("span span")?.textContent,
  );

const lastPutBody = () =>
  vi.mocked(api.put).mock.calls.at(-1)?.[1] as {
    maxConcurrent: number;
    leadMinutes: number;
    timings: Record<string, number>;
    kinds: { kind: string; enabled: boolean; roleIds: number[] }[];
  };

beforeEach(() => {
  section.mount();
  vi.mocked(api.get).mockImplementation((path: string) =>
    Promise.resolve(
      path === "/api/live-activities/settings"
        ? settings()
        : {
            scheduleRemindersEnabled: false,
            scheduleReminderLeadMinutes: 15,
            defaultScheduleReminderLeadMinutes: 15,
          },
    ),
  );
  vi.mocked(api.put).mockImplementation((_path: string, body: unknown) => {
    const b = body as ReturnType<typeof lastPutBody>;
    return Promise.resolve({
      maxConcurrent: b.maxConcurrent,
      leadMinutes: b.leadMinutes,
      defaultLeadMinutes: 15,
      leadMinutesCustom: b.leadMinutes !== 15,
      timings: Object.fromEntries(
        Object.entries(b.timings).map(([key, value]) => {
          const dflt = settings().timings[key as "deadlineLead"].default;
          return [key, { value, default: dflt, custom: value !== dflt }];
        }),
      ),
      roles,
      kinds: b.kinds.map((k, priority) => ({ ...k, priority, requiredCapability: null })),
    });
  });
});

afterEach(() => {
  section.unmount();
  vi.mocked(api.put).mockReset();
  vi.mocked(api.get).mockReset();
});

describe("LiveActivitiesTab", () => {
  it("lists every kind in priority order with its roles, and starts saved", async () => {
    await render();
    expect(rowNames()).toEqual([
      "liveActivityKindActivity",
      "liveActivityKindAttendeeActivity",
      "liveActivityKindQueue",
      "liveActivityKindAccreditation",
      "liveActivityKindDeadline",
    ]);
    expect(section.container.textContent).toContain("Staff");
    expect(section.container.textContent).toContain("liveActivityNoRoles");
    expect(section.container.textContent).toContain("liveActivityAllRoles");
    expect(section.container.textContent).not.toContain("liveActivityRequiredPermission");
    await act(async () => userEvent.click(rowButton("liveActivityKindActivity")));
    expect(section.container.textContent).toContain("liveActivityRequiredPermission");
    expect(section.container.querySelector("[data-contextual-save-bar]")).toBeNull();
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("moves a kind down and sends the new order as priority", async () => {
    const user = userEvent.setup();
    await render();
    await act(async () => user.click(rowButton("liveActivityKindActivity")));
    expect(button("moveUp").disabled).toBe(true);
    await act(async () => user.click(button("moveDown")));
    expect(rowNames()[0]).toBe("liveActivityKindAttendeeActivity");
    expect(rowNames()[1]).toBe("liveActivityKindActivity");
    expect(section.onDirtyChange).toHaveBeenLastCalledWith(true);

    await act(async () => user.click(button("saveChanges")));
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.put).toHaveBeenCalledWith("/api/live-activities/settings", expect.anything());
    const body = lastPutBody();
    expect(body.kinds.map((k) => k.kind)).toEqual([
      "attendee_activity",
      "activity",
      "queue",
      "accreditation",
      "deadline",
    ]);
    expect(body.kinds[1]).toEqual({ kind: "activity", enabled: true, roleIds: [1] });
    expect(section.container.querySelector("[data-contextual-save-bar]")).toBeNull();
  });

  it("disables a kind from its row switch", async () => {
    const user = userEvent.setup();
    await render();
    const rowSwitches = [...section.container.querySelectorAll("li button[role='switch']")];
    expect(rowSwitches).toHaveLength(KINDS.length);
    await act(async () => user.click(rowSwitches[2]));
    await act(async () => user.click(button("saveChanges")));
    const body = lastPutBody();
    expect(body.kinds.find((k) => k.kind === "queue")?.enabled).toBe(false);
    expect(body.kinds.filter((k) => k.enabled)).toHaveLength(KINDS.length - 1);
  });

  it("selects roles in a kind's editor and sends every kind exactly once", async () => {
    const user = userEvent.setup();
    await render();
    await act(async () => user.click(rowButton("liveActivityKindQueue")));
    const participants = section.container.querySelector<HTMLButtonElement>(
      "#live-activity-queue-role-2",
    );
    expect(participants).not.toBeNull();
    await act(async () => user.click(participants as HTMLButtonElement));
    await act(async () => user.click(button("saveChanges")));
    const body = lastPutBody();
    expect(body.kinds.find((k) => k.kind === "queue")?.roleIds).toEqual([2]);
    expect(new Set(body.kinds.map((k) => k.kind)).size).toBe(KINDS.length);
    expect(body.kinds).toHaveLength(KINDS.length);
    expect(body.maxConcurrent).toBe(2);
  });

  it("edits the lead time, validates its range and resets to the default", async () => {
    const user = userEvent.setup();
    await render();
    const input = section.container.querySelector<HTMLInputElement>("#live-activities-lead");
    expect(input?.value).toBe("15");
    expect(section.container.textContent).not.toContain("liveActivitiesLeadReset");

    await act(async () => user.clear(input as HTMLInputElement));
    await act(async () => user.type(input as HTMLInputElement, "300"));
    expect(button("saveChanges").disabled).toBe(true);
    expect(input?.getAttribute("aria-invalid")).toBe("true");

    await act(async () => user.clear(input as HTMLInputElement));
    await act(async () => user.type(input as HTMLInputElement, "45"));
    expect(button("saveChanges").disabled).toBe(false);
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody().leadMinutes).toBe(45);

    await act(async () => user.click(button("liveActivitiesLeadReset")));
    expect(input?.value).toBe("15");
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody().leadMinutes).toBe(15);
  });

  it("edits a kind's timings inline, shows the range error and resets to the default", async () => {
    const user = userEvent.setup();
    await render();
    // Only the deadline and accreditation editors carry timing fields.
    expect(section.container.querySelector("#live-activity-timing-deadlineLead")).toBeNull();

    await act(async () => user.click(rowButton("liveActivityKindDeadline")));
    const closing = section.container.querySelector<HTMLInputElement>(
      "#live-activity-timing-deadlineClosing",
    );
    expect(closing?.value).toBe("15");
    expect(section.container.textContent).toContain("liveActivityTimingDeadlineLeadHint");

    await act(async () => user.clear(closing as HTMLInputElement));
    await act(async () => user.type(closing as HTMLInputElement, "999"));
    expect(closing?.value).toBe("999");
    expect(closing?.getAttribute("aria-invalid")).toBe("true");
    expect(section.container.textContent).toContain("timingRangeError");
    expect(button("saveChanges").disabled).toBe(true);

    await act(async () => user.clear(closing as HTMLInputElement));
    await act(async () => user.type(closing as HTMLInputElement, "30"));
    expect(section.container.textContent).not.toContain("timingRangeError");
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody().timings).toEqual({
      deadlineLead: 180,
      deadlineClosing: 30,
      accreditationLead: 60,
      accreditationTail: 60,
    });

    await act(async () => user.click(button("liveActivitiesLeadReset")));
    expect(closing?.value).toBe("15");
    await act(async () => user.click(button("saveChanges")));
    expect(lastPutBody().timings.deadlineClosing).toBe(15);

    await act(async () => user.click(rowButton("liveActivityKindAccreditation")));
    expect(
      section.container.querySelector("#live-activity-timing-accreditationLead"),
    ).not.toBeNull();
    expect(
      section.container.querySelector("#live-activity-timing-accreditationTail"),
    ).not.toBeNull();
  });

  it("keeps the draft and reports an error when saving fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.put).mockRejectedValue(new Error("boom"));
    await render();
    await act(async () => user.click(rowButton("liveActivityKindActivity")));
    await act(async () => user.click(button("moveDown")));
    await act(async () => user.click(button("saveChanges")));
    expect(section.container.querySelector("[data-contextual-save-bar]")).not.toBeNull();
    expect(rowNames()[0]).toBe("liveActivityKindAttendeeActivity");
    expect(button("saveChanges").disabled).toBe(false);
  });

  it("shows a retryable error when the settings cannot load", async () => {
    const user = userEvent.setup();
    const read = vi.mocked(api.get).getMockImplementation();
    let fail = true;
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path !== "/api/live-activities/settings" || !fail) return read?.(path) as Promise<never>;
      fail = false;
      return Promise.reject(new Error("down"));
    });
    await render();
    expect(section.container.textContent).toContain("couldNotLoadLiveActivities");
    await act(async () => user.click(button("retry")));
    expect(rowNames()).toHaveLength(KINDS.length);
  });
});

it("reuses the settled read across a screen remount (#1503)", async () => {
  await render();
  await section.remount();
  expect(vi.mocked(api.get)).toHaveBeenCalledTimes(2);
});
