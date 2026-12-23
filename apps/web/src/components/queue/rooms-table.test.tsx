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
    ...overrides,
  }) as Room;

describe("RoomsTable (H29, docs/ui-standard.md §3)", () => {
  let container: HTMLDivElement;
  let root: Root;
  const edit = vi.fn();
  beforeEach(() => {
    edit.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <LocaleProvider>
          <RoomsTable
            rooms={[room(7), room(8)]}
            onOpenEdit={edit}
            loading={false}
            error={null}
            onRetry={async () => {}}
            emptyTitle=""
            emptyAction={null}
            onOpenDelete={() => {}}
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
    expect(edit).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("hides the columns every room shares", () => {
    const table = container.querySelector("table");
    expect(table?.textContent).not.toContain("Hall");
    expect(table?.textContent).toContain("Globex");
  });
});
