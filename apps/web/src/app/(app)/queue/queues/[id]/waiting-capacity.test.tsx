import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { QueueGroup } from "@/lib/queue";
import { setupReactRoot } from "@/test/react-root";
import { WaitingCapacity } from "./waiting-capacity";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, string>) =>
      values ? `${key} ${Object.values(values).join(" ")}` : key,
    language: "en",
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const room = (id: number, maxInWaitingArea: number | null) => ({
  id,
  name: `Room ${id}`,
  maxInWaitingArea,
});

describe("Waiting room capacity of a queue (H29, H46)", () => {
  const dom = setupReactRoot();
  const user = userEvent.setup();

  async function render(rooms: ReturnType<typeof room>[], canEditRooms = true) {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onSaveRoom = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      dom.root.render(
        <WaitingCapacity
          queue={{ maxInWaitingArea: 2, rooms } as unknown as QueueGroup}
          canEditRooms={canEditRooms}
          onSave={onSave}
          onSaveRoom={onSaveRoom}
        />,
      ),
    );
    return { onSave, onSaveRoom };
  }
  const button = (label: string) =>
    dom.container.querySelector<HTMLButtonElement>(`button[aria-label^="${label}:"]`);
  async function write(label: string, value: string) {
    await act(async () => user.click(button(label)!));
    const input = dom.container.querySelector("input")!;
    await act(async () => user.clear(input));
    await act(async () => user.type(input, `${value}{Enter}`));
  }

  it("edits the default, and shows no rooms when only one serves the queue", async () => {
    const { onSave } = await render([room(1, null)]);
    expect(dom.container.textContent).not.toContain("Room 1");
    await write("waitingCapacityDefault", "0");
    expect(onSave).toHaveBeenCalledWith(0);
  });

  it("shows what each room applies, sets its own and goes back to the queue's when emptied", async () => {
    const { onSaveRoom } = await render([room(1, null), room(2, 5)]);
    expect(button("Room 1")?.textContent).toBe("waitingCapacityFromQueue 2");
    expect(button("Room 2")?.textContent).toBe("5");
    await write("Room 1", "4");
    expect(onSaveRoom).toHaveBeenLastCalledWith(1, 4);
    await write("Room 2", "");
    expect(onSaveRoom).toHaveBeenLastCalledWith(2, null);
  });

  it("lets a company read its rooms' values without changing them", async () => {
    await render([room(1, null), room(2, 5)], false);
    expect(button("waitingCapacityDefault")).not.toBeNull();
    expect(button("Room 2")).toBeNull();
    expect(dom.container.textContent).toContain("Room 25");
  });
});
