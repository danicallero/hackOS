import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicEvent } from "@/components/public/public-types";
import type { RoomView } from "@/lib/queue";
import { RoomsView } from "./rooms-view";

vi.mock("@/lib/i18n", () => {
  const locale = { language: "en", t: (key: string) => key, setLanguage: () => undefined };
  return { useLocale: () => locale };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const room = (id: number, extra: Partial<RoomView>) =>
  ({
    room: { id, name: `Room ${id}`, location: "Floor 1" },
    state: { is_paused: true },
    challenge: null,
    active: null,
    called: [],
    next: [],
    has_called: false,
    crossRoomSkips: [],
    ...extra,
  }) as unknown as RoomView;

const show = (rooms: RoomView[]) =>
  act(async () =>
    root.render(<RoomsView rooms={rooms} event={{ name: "Event" } as unknown as PublicEvent} />),
  );

describe("the rooms wall before judging (H41)", () => {
  const idle = room(1, {
    idle: true,
    host: { enterprise_name: "Acme", challenges: ["Open data"] },
  });

  it("lists each room with who sits in it", async () => {
    await show([idle]);
    for (const text of ["Room 1", "Floor 1", "Acme", "Open data"])
      expect(container.textContent).toContain(text);
  });

  it("leaves the wall to the live rooms once one has called", async () => {
    const live = room(2, {
      idle: false,
      called: [{ id: 7, repo_name: "Team Seven" }] as unknown as RoomView["called"],
    });
    await show([idle, live]);
    expect(container.textContent).toContain("Team Seven");
    expect(container.textContent).not.toContain("Room 1");
  });
});
