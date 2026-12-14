import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";
import type { EventConfig } from "@/lib/types";
import { EventConfigProvider } from "./event-config-context";
import { EventTab } from "./event-tab";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
const apiMock = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, api: apiMock }));
const labels: Record<string, string> = {
  projectAudienceTeam: "Team only",
  projectAudienceAttendees: "Attendees",
  projectAudiencePublic: "Everyone",
  projectAudienceStaff: "Staff and sponsors",
};
const translate = (key: string) => labels[key] ?? key;
const localeValue = { t: translate };
vi.mock("@/lib/i18n", () => ({ useLocale: () => localeValue }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetServerStateForTests();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  apiMock.get.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("project deadlines view", () => {
  it.each([
    ["keeps the stored audience selected", "public", ["Team only", "Everyone"]],
    [
      "falls back to a listed audience when the stored value is unknown",
      "participants",
      ["Team only", "Staff and sponsors"],
    ],
  ])("%s instead of a blank, dirty form", async (_name, audience, expected) => {
    apiMock.get.mockResolvedValue({
      timezone: "Europe/Madrid",
      projectDraftsOpenAt: "2026-09-23T00:00:00.000Z",
      projectSubmissionsCloseAt: "2026-10-18T00:00:00.000Z",
      projectDraftVisibility: "team_only",
      projectGalleryAudience: audience,
      projectGalleryOpensAt: null,
      projectMaxTeamSize: null,
      projectGithubRequired: false,
    } as unknown as EventConfig);
    const onDirtyChange = vi.fn();
    await act(async () =>
      root.render(
        <EventConfigProvider>
          <EventTab view="participants" onDirtyChange={onDirtyChange} />
        </EventConfigProvider>,
      ),
    );
    const triggers = () =>
      [...container.querySelectorAll('button[role="combobox"]')].map((node) => node.textContent);
    await vi.waitFor(() => expect(triggers()).toHaveLength(2));
    expect(triggers()).toEqual(expected);
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it("says what a blank project deadline means (H17)", async () => {
    apiMock.get.mockResolvedValue({
      timezone: "Europe/Madrid",
      projectDraftsOpenAt: null,
      projectSubmissionsCloseAt: null,
      projectGalleryOpensAt: null,
      projectDraftVisibility: "team_only",
      projectGalleryAudience: "public",
    } as unknown as EventConfig);
    await act(async () =>
      root.render(
        <EventConfigProvider>
          <EventTab view="participants" onDirtyChange={() => {}} />
        </EventConfigProvider>,
      ),
    );
    await vi.waitFor(() => expect(container.textContent).toContain("projectGalleryNeverOpens"));
    expect(container.textContent).toContain("projectOpensWithHacking");
    expect(container.textContent).toContain("projectClosesWithHacking");
  });
});
