import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import type { EventDatesConfig } from "@/lib/types";
import { DatesTab } from "./dates-tab";
import { EventConfigProvider } from "./event-config-context";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
const apiMock = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, api: apiMock }));
const session = vi.hoisted(() => ({ capabilities: [] as string[] }));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => session.capabilities.includes(capability),
}));
const localeValue = { t: (key: string) => key, language: "en" };
vi.mock("@/lib/i18n", () => ({ useLocale: () => localeValue }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const empty: EventDatesConfig = {
  name: "Ejemplo",
  timezone: "Europe/Madrid",
  showStartCountdown: false,
  eventReminder: null,
  eventStartsAt: null,
  eventEndsAt: null,
  presenceAutoEntryAt: null,
  hackingStartsAt: null,
  hackingEndsAt: null,
  projectDraftsOpenAt: null,
  projectSubmissionsCloseAt: null,
  helpersStartAt: null,
  helpersEndAt: null,
  projectGalleryOpensAt: null,
  judgingStartsAt: null,
  judgingEndsAt: null,
  applications: [],
};
const filled: EventDatesConfig = {
  ...empty,
  eventStartsAt: "2027-02-26T16:00:00.000Z",
  presenceAutoEntryAt: "2027-02-26T16:00:00.000Z",
  hackingStartsAt: "2027-02-26T20:00:00.000Z",
  hackingEndsAt: "2027-02-28T08:00:00.000Z",
  judgingStartsAt: "2027-02-28T09:00:00.000Z",
  judgingEndsAt: "2027-02-28T12:30:00.000Z",
  projectGalleryOpensAt: "2027-02-28T16:00:00.000Z",
  eventEndsAt: "2027-02-28T17:00:00.000Z",
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetServerStateForTests();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  window.scrollBy = () => {};
  session.capabilities = [
    CAPABILITIES.EVENT_MANAGE,
    CAPABILITIES.PRESENCE_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.APPLICATIONS_MANAGE,
  ];
  apiMock.patch.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(saved: EventDatesConfig, restMinutes = 5, wishOpensAt: string | null = null) {
  let queueSettings = { handoff_buffer_minutes: restMinutes, wish_opens_at: wishOpensAt };
  apiMock.get.mockReset().mockImplementation(async (path: string) => {
    if (path === "/api/event/dates") return saved;
    if (path === "/api/queue/settings") return queueSettings;
    return { name: saved.name, timezone: saved.timezone };
  });
  type Body = { handoffBufferMinutes?: number; wishOpensAt?: string | null };
  apiMock.patch.mockImplementation(async (path: string, body: Body) => {
    if (path !== "/api/queue/settings") return saved;
    queueSettings = {
      handoff_buffer_minutes: body.handoffBufferMinutes ?? queueSettings.handoff_buffer_minutes,
      wish_opens_at:
        body.wishOpensAt === undefined ? queueSettings.wish_opens_at : body.wishOpensAt,
    };
    return queueSettings;
  });
  await act(async () =>
    root.render(
      <EventConfigProvider>
        <DatesTab onDirtyChange={() => {}} />
      </EventConfigProvider>,
    ),
  );
  await vi.waitFor(() => expect(container.querySelector("form")).not.toBeNull());
}

const row = (key: string) => document.getElementById(`date-${key}`) as HTMLButtonElement;
const toggle = (key: string) => act(async () => row(key).click());
const rowsInOrder = () =>
  [...container.querySelectorAll("button[id^=date-][aria-expanded]")].map((button) =>
    button.id.slice(5),
  );

function input(kind: "date" | "time") {
  return container.querySelector(`[id^=date-] input[data-part="${kind}"]`) as HTMLInputElement;
}

async function type(target: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const leave = (target: HTMLInputElement) =>
  act(async () => {
    target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });

const choice = (label: string) =>
  [...container.querySelectorAll("label")]
    .find((node) => node.textContent === label)
    ?.querySelector("input") as HTMLInputElement;
const choose = (label: string) => act(async () => choice(label).click());
const save = () => act(async () => container.querySelector("form")?.requestSubmit());

describe("event dates (H17, H47, H49)", () => {
  it("lists every date in the order it happens", async () => {
    await render({
      ...filled,
      applications: [
        { id: 4, name: "Mentoría", openAt: "2026-12-15T09:00:00.000Z", closeAt: null },
      ],
    });
    expect(rowsInOrder()).toEqual([
      "application:4:openAt",
      "eventStartsAt",
      "presenceAutoEntryAt",
      "hackingStartsAt",
      "projectDraftsOpenAt",
      "helpersStartAt",
      "hackingEndsAt",
      "projectSubmissionsCloseAt",
      "helpersEndAt",
      "judgingStartsAt",
      "judgingEndsAt",
      "projectGalleryOpensAt",
      "eventEndsAt",
      "application:4:closeAt",
      "eventReminderScheduledAt",
    ]);
  });

  it("proposes the previous day and saves only the dates that were set", async () => {
    await render(empty);
    await toggle("eventStartsAt");
    await type(input("date"), "2027-02-26");
    await toggle("hackingStartsAt");
    expect(input("date").value).toBe("26 Feb 2027");
    expect(input("time").value).toBe("");
    await type(input("time"), "12:00");
    await toggle("hackingEndsAt");
    await save();
    expect(apiMock.patch).toHaveBeenCalledExactlyOnceWith("/api/event/dates", {
      eventStartsAt: "2027-02-25T23:00:00.000Z",
      presenceAutoEntryAt: "2027-02-25T23:00:00.000Z",
      hackingStartsAt: "2027-02-26T11:00:00.000Z",
    });
  });

  it("keeps an open row in place and moves it to its time once closed", async () => {
    await render(filled);
    const before = rowsInOrder();
    await toggle("projectGalleryOpensAt");
    await type(input("time"), "18:30");
    expect(rowsInOrder()).toEqual(before);
    await toggle("projectGalleryOpensAt");
    expect(rowsInOrder().slice(-3, -1)).toEqual(["eventEndsAt", "projectGalleryOpensAt"]);
    expect(document.activeElement).toBe(row("projectGalleryOpensAt"));
  });

  it("saves the three owners of the dates in one request", async () => {
    await render({ ...filled, applications: [{ id: 4, name: "A", openAt: null, closeAt: null }] });
    await toggle("eventEndsAt");
    await type(input("time"), "19:00");
    await toggle("judgingEndsAt");
    await type(input("time"), "14:00");
    await toggle("application:4:closeAt");
    await choose("chooseDateAndTime");
    await type(input("date"), "2027-01-31");
    await type(input("time"), "23:59");
    await save();
    expect(apiMock.patch).toHaveBeenCalledExactlyOnceWith("/api/event/dates", {
      eventEndsAt: "2027-02-28T18:00:00.000Z",
      judgingEndsAt: "2027-02-28T13:00:00.000Z",
      applications: [{ id: 4, closeAt: "2027-01-31T22:59:00.000Z" }],
    });
  });

  it("shows only the dates each capability owns (H8)", async () => {
    session.capabilities = [CAPABILITIES.QUEUE_ADMIN];
    await render(filled);
    expect(rowsInOrder()).toEqual(["judgingStartsAt", "judgingEndsAt"]);
  });
});

describe("dates that follow another (H17, H24, H62)", () => {
  it("gives the support team a date of its own", async () => {
    await render(filled);
    expect(row("helpersStartAt").textContent).toContain("whenHackingStarts");
    await toggle("helpersEndAt");
    await choose("chooseDateAndTime");
    await type(input("time"), "12:00");
    await save();
    expect(apiMock.patch).toHaveBeenCalledExactlyOnceWith("/api/event/dates", {
      helpersEndAt: "2027-02-28T11:00:00.000Z",
    });
  });

  it("sends an own support team date as unset once it follows the hacking again (H62)", async () => {
    await render({ ...filled, helpersEndAt: "2027-02-28T11:00:00.000Z" });
    await toggle("helpersEndAt");
    await choose("whenHackingEnds");
    await save();
    expect(apiMock.patch).toHaveBeenCalledExactlyOnceWith("/api/event/dates", {
      helpersEndAt: null,
    });
  });

  it("moves with the date it follows, and only that one is sent", async () => {
    await render(filled);
    await toggle("hackingEndsAt");
    await type(input("time"), "08:00");
    await toggle("projectSubmissionsCloseAt");
    expect(choice("whenHackingEnds").checked).toBe(true);
    await save();
    expect(apiMock.patch).toHaveBeenCalledWith("/api/event/dates", {
      hackingEndsAt: "2027-02-28T07:00:00.000Z",
    });
  });

  it("takes a date of its own, starting from the one it followed, and can go back", async () => {
    await render(filled);
    await toggle("projectSubmissionsCloseAt");
    await choose("chooseDateAndTime");
    expect([input("date").value, input("time").value]).toEqual(["28 Feb 2027", "09:00"]);
    await type(input("time"), "10:30");
    await save();
    expect(apiMock.patch).toHaveBeenCalledWith("/api/event/dates", {
      projectSubmissionsCloseAt: "2027-02-28T09:30:00.000Z",
    });
    await toggle("projectSubmissionsCloseAt");
    await choose("whenHackingEnds");
    expect(input("time")).toBeNull();
    await save();
    expect(apiMock.patch).toHaveBeenCalledTimes(1);
  });

  it("follows again when its own date is left blank", async () => {
    await render({ ...filled, projectSubmissionsCloseAt: "2027-02-28T09:30:00.000Z" });
    await toggle("projectSubmissionsCloseAt");
    await type(input("date"), "");
    await leave(input("date"));
    expect(input("time").value).toBe("");
    await toggle("projectSubmissionsCloseAt");
    expect(row("projectSubmissionsCloseAt").textContent).toContain("whenHackingEnds");
  });

  it("stops opening the gallery through its own answer (H49)", async () => {
    await render(filled);
    await toggle("projectGalleryOpensAt");
    await choose("projectGalleryNeverOpens");
    expect(choice("chooseDateAndTime").checked).toBe(false);
    await save();
    expect(apiMock.patch).toHaveBeenCalledWith("/api/event/dates", { projectGalleryOpensAt: null });
  });
});

describe("dates out of order (H17, H39)", () => {
  it("names the conflict on its row and opens it instead of saving", async () => {
    await render(filled);
    await toggle("judgingEndsAt");
    await type(input("time"), "09:30");
    expect(container.textContent).not.toContain("dateMustFollow");
    await toggle("judgingEndsAt");
    expect(document.getElementById("date-judgingEndsAt-error")?.textContent).toContain(
      "dateMustFollow",
    );
    await save();
    expect(apiMock.patch).not.toHaveBeenCalled();
    expect(row("judgingEndsAt").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(row("judgingEndsAt"));
  });
});

describe("submissions closing after judging starts (H17, H39)", () => {
  const warning = () => document.getElementById("date-projectSubmissionsCloseAt-warning");

  it("warns on the submissions row before saving and still saves", async () => {
    await render(filled);
    expect(warning()).toBeNull();
    await toggle("projectSubmissionsCloseAt");
    await choose("chooseDateAndTime");
    await type(input("time"), "10:00");
    expect(warning()).toBeNull();
    await type(input("time"), "10:30");
    expect(warning()?.textContent).toBe("submissionsCloseDuringJudging");
    expect(row("projectSubmissionsCloseAt").getAttribute("aria-describedby")).toBe(warning()?.id);
    await save();
    expect(apiMock.patch).toHaveBeenCalledExactlyOnceWith("/api/event/dates", {
      projectSubmissionsCloseAt: "2027-02-28T09:30:00.000Z",
    });
  });

  it("warns when judging moves before the hacking end that submissions follow", async () => {
    await render(filled);
    await toggle("judgingStartsAt");
    await type(input("time"), "08:30");
    expect(warning()).not.toBeNull();
    await type(input("time"), "09:30");
    expect(warning()).toBeNull();
  });

  it("shows the order error alone when the close is also before creation opens", async () => {
    await render({ ...filled, judgingStartsAt: "2027-02-26T08:00:00.000Z" });
    await toggle("projectSubmissionsCloseAt");
    await choose("chooseDateAndTime");
    await type(input("date"), "2027-02-26");
    await toggle("projectSubmissionsCloseAt");
    expect(document.getElementById("date-projectSubmissionsCloseAt-error")).not.toBeNull();
    expect(warning()).toBeNull();
  });
});

describe("rest between rooms (H30)", () => {
  const field = () => document.getElementById("judging-rest") as HTMLInputElement | null;
  const saveButton = () =>
    [...container.querySelectorAll("button")].find((b) => b.textContent === "saveChanges");

  it("loads beside the dates and saves only itself", async () => {
    await render(filled, 7);
    expect(field()?.value).toBe("7");
    expect(container.textContent).toContain("judgingRestHint");
    await type(field() as HTMLInputElement, "0");
    await save();
    expect(apiMock.patch.mock.calls).toEqual([
      ["/api/queue/settings", { handoffBufferMinutes: 0 }],
    ]);
    expect(field()?.value).toBe("0");
    expect(saveButton()).toBeUndefined();
  });

  it.each(["61", "-1", "2.5", ""])("does not save %j", async (value) => {
    await render(filled);
    await type(field() as HTMLInputElement, value);
    expect(container.textContent).toContain("timingRangeError");
    await save();
    expect(apiMock.patch).not.toHaveBeenCalled();
  });

  it("leaves a larger value stored earlier alone", async () => {
    await render(filled, 90);
    expect(field()?.value).toBe("90");
    expect(container.textContent).not.toContain("timingRangeError");
  });

  it("keeps what could not be saved, and says why", async () => {
    await render(filled);
    apiMock.patch.mockRejectedValue(new Error("down"));
    await type(field() as HTMLInputElement, "12");
    await save();
    expect(container.textContent).toContain("couldNotSaveJudgingRest");
    expect(field()?.value).toBe("12");
  });

  it("is not read nor shown without queue administration", async () => {
    session.capabilities = [CAPABILITIES.EVENT_MANAGE];
    await render(filled);
    expect(field()).toBeNull();
    expect(apiMock.get).not.toHaveBeenCalledWith("/api/queue/settings", expect.anything());
    expect(apiMock.get).not.toHaveBeenCalledWith("/api/queue/settings");
  });
});

describe("from when teams choose when to present (H20)", () => {
  const field = () => document.getElementById("judging-wish-opens") as HTMLInputElement;
  const part = (kind: "date" | "time") =>
    field()
      .closest('[data-slot="datetime-input"]')
      ?.querySelector(`[data-part="${kind}"]`) as HTMLInputElement;

  it("is saved in the event's time zone, alone, and emptied again", async () => {
    await render(filled);
    expect(field().value).toBe("");
    await type(part("date"), "2027-02-26");
    await type(part("time"), "18:00");
    await save();
    expect(apiMock.patch.mock.calls).toEqual([
      ["/api/queue/settings", { wishOpensAt: "2027-02-26T17:00:00.000Z" }],
    ]);
    await type(part("date"), "");
    await leave(part("date"));
    await save();
    expect(apiMock.patch.mock.calls.at(-1)).toEqual(["/api/queue/settings", { wishOpensAt: null }]);
  });

  it("cannot be after the judging starts, as it is being edited", async () => {
    await render(
      { ...filled, judgingStartsAt: "2027-02-28T09:00:00.000Z" },
      5,
      "2027-02-27T17:00:00.000Z",
    );
    expect(container.textContent).not.toContain("apiError_judging_wish_opens_too_late");
    await type(part("date"), "2027-02-28");
    expect(container.textContent).toContain("apiError_judging_wish_opens_too_late");
    await save();
    expect(apiMock.patch).not.toHaveBeenCalled();
  });
});
