import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import type { EventConfig } from "@/lib/types";
import { DatesTab } from "./dates-tab";
import { EventConfigProvider } from "./event-config-context";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
const apiMock = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, api: apiMock }));
const session = vi.hoisted(() => ({ capabilities: [] as string[] }));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => session.capabilities.includes(capability),
}));
const queueMock = vi.hoisted(() => ({
  getQueueSettings: vi.fn(),
  updateQueueSettings: vi.fn(),
}));
vi.mock("@/lib/queue", () => queueMock);
const localeValue = { t: (key: string) => key, language: "en" };
vi.mock("@/lib/i18n", () => ({ useLocale: () => localeValue }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const config = {
  name: "HackUDC",
  timezone: "Europe/Madrid",
  eventStartsAt: null,
  eventEndsAt: null,
  hackingStartsAt: null,
  hackingEndsAt: null,
  presenceAutoEntryAt: null,
  projectDraftsOpenAt: null,
  projectSubmissionsCloseAt: null,
  projectGalleryOpensAt: null,
  showStartCountdown: false,
} as unknown as EventConfig;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetServerStateForTests();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  session.capabilities = [CAPABILITIES.EVENT_MANAGE];
  apiMock.get.mockReset().mockResolvedValue(config);
  apiMock.put.mockReset().mockImplementation(async () => config);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render() {
  await act(async () =>
    root.render(
      <EventConfigProvider>
        <DatesTab onDirtyChange={() => {}} />
      </EventConfigProvider>,
    ),
  );
  await vi.waitFor(() => expect(container.querySelector('input[type="date"]')).not.toBeNull());
}

function inputs(label: string) {
  const node = [...container.querySelectorAll("label")].find((l) => l.textContent === label);
  const date = document.getElementById(node?.htmlFor ?? "") as HTMLInputElement;
  return {
    date,
    time: date.parentElement?.querySelector('input[type="time"]') as HTMLInputElement,
  };
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function save() {
  await act(async () => container.querySelector("form")?.requestSubmit());
}

const DOORS = "eventStartsLabel";
const HACKING = "hackingStartsLabel, projectDraftsOpenAtLabel";
const ENDS = "eventEndsLabel";

describe("event dates (H47, H49)", () => {
  it("proposes the day downwards without overwriting a date set further down", async () => {
    await render();
    await type(inputs(DOORS).date, "2027-02-26");
    expect(inputs(HACKING).date.value).toBe("2027-02-26");
    expect(inputs(HACKING).time.value).toBe("");

    await type(inputs(ENDS).date, "2027-02-28");
    await type(inputs(DOORS).date, "2027-03-05");
    expect(inputs(HACKING).date.value).toBe("2027-03-05");
    expect(inputs(ENDS).date.value).toBe("2027-02-28");
  });

  it("saves only the dates that were set, not the proposed days", async () => {
    await render();
    await type(inputs(DOORS).date, "2027-02-26");
    await type(inputs(HACKING).time, "12:00");
    await save();
    expect(apiMock.put).toHaveBeenCalledWith("/api/event", {
      eventStartsAt: "2027-02-25T23:00:00.000Z",
      hackingStartsAt: "2027-02-26T11:00:00.000Z",
    });
  });

  it("splits a linked pair into two datetimes (H17)", async () => {
    await render();
    await type(inputs(HACKING).date, "2027-02-26");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="unlinkDates"]')?.click(),
    );
    expect(inputs("projectDraftsOpenAtLabel").date.value).toBe("2027-02-26");
    await type(inputs("projectDraftsOpenAtLabel").time, "09:00");
    await save();
    expect(apiMock.put).toHaveBeenCalledWith("/api/event", {
      hackingStartsAt: "2027-02-25T23:00:00.000Z",
      projectDraftsOpenAt: "2027-02-26T08:00:00.000Z",
    });
  });
});
