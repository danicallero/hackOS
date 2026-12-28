import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomsTable } from "@/components/queue/rooms-table";
import { LocaleProvider } from "@/lib/i18n";
import type { Room } from "@/lib/queue";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/queue/rooms",
}));
vi.mock("@/lib/session", () => ({ useMe: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const room = (id: number, overrides: Partial<Room> = {}) =>
  ({
    id,
    name: `Room ${id}`,
    location: "Hall",
    status: "paused",
    enterprise_id: 10,
    enterprise_name: id === 7 ? "ACME" : "Globex",
    queue_name: id === 7 ? "Open data" : null,
    ...overrides,
  }) as Room;

describe("RoomsTable (H29, docs/design/ui-standard.md §3)", () => {
  let container: HTMLDivElement;
  let root: Root;
  const edit = vi.fn();
  const switchRoom = vi.fn();
  beforeEach(() => {
    edit.mockReset();
    switchRoom.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <LocaleProvider>
          <RoomsTable
            rooms={[room(10), room(8, { status: "active" }), room(7)]}
            onOpenEdit={edit}
            loading={false}
            error={null}
            onRetry={async () => {}}
            onOpenDelete={() => {}}
            onSwitch={switchRoom}
            switchingId={null}
          />
        </LocaleProvider>,
      ),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("edits nothing in a row", () => {
    expect(
      container
        .querySelector("table")
        ?.querySelector("select, input, [role=combobox], [role=switch]"),
    ).toBeNull();
  });

  it("opens the room's editor from its row", () => {
    const opener = container.querySelector<HTMLButtonElement>("tbody tr td button");
    expect(opener?.textContent).toBe("Room 7");
    act(() => opener?.click());
    expect(edit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 7 }));
  });

  it("pauses or resumes the room of the row without opening it (H35)", () => {
    // The first button of a row opens it.
    const [resume, pause] = [...container.querySelectorAll("tbody tr")].map(
      (row) => row.querySelectorAll<HTMLButtonElement>("button")[1],
    );
    expect(resume.getAttribute("aria-label")).not.toBe(pause.getAttribute("aria-label"));
    act(() => resume.click());
    act(() => pause.click());
    expect(switchRoom.mock.calls).toEqual([
      [expect.objectContaining({ id: 7 }), true],
      [expect.objectContaining({ id: 8 }), false],
    ]);
    expect(edit).not.toHaveBeenCalled();
  });

  it("lists the rooms by name, counting the numbers in it", () => {
    const names = [...container.querySelectorAll("tbody tr td:first-child")].map(
      (cell) => cell.textContent,
    );
    expect(names).toEqual(["Room 7", "Room 8", "Room 10"]);
  });

  it("says which queue each room serves, blank when none (H46)", () => {
    const cells = [...container.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")].slice(1, 3).map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      ["ACME", "Open data"],
      ["Globex", ""],
      ["Globex", ""],
    ]);
  });

  it("hides the columns every room shares", () => {
    const table = container.querySelector("table");
    expect(table?.textContent).not.toContain("Hall");
    expect(table?.textContent).toContain("Globex");
  });
});
