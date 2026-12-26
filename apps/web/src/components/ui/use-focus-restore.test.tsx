import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { AlertModal } from "@/components/common/alert-modal";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let reload = () => {};

/** The list reloads after the confirmation has closed, as a page does once its request settles. */
function Rooms({ initial }: { initial: string[] }) {
  const [rooms, setRooms] = useState(initial);
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <main id="main-content" tabIndex={-1}>
      <ul>
        {rooms.map((room) => (
          <li key={room}>
            <button type="button" onClick={() => setDeleting(room)}>
              {`Delete ${room}`}
            </button>
          </li>
        ))}
      </ul>
      <AlertModal
        open={deleting !== null}
        title="Delete"
        description="For good"
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() => {
          const gone = deleting;
          setDeleting(null);
          reload = () => setRooms((current) => current.filter((room) => room !== gone));
        }}
      />
    </main>
  );
}

const user = userEvent.setup({ pointerEventsCheck: 0 });
let unmount = () => {};
afterEach(() => unmount());

async function deleteFirst(initial: string[]) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await act(async () => root.render(<Rooms initial={initial} />));
  const press = (name: string) =>
    act(async () =>
      user.click(
        [...document.querySelectorAll("button")].find((node) => node.textContent === name)!,
      ),
    );
  await press(`Delete ${initial[0]}`);
  await press("Confirm");
  await act(async () => reload());
}

it("moves to the next row once the reload removes the deleted one", async () => {
  await deleteFirst(["North", "South"]);
  expect(document.activeElement?.textContent).toBe("Delete South");
});

it("falls back to the page when no row is left", async () => {
  await deleteFirst(["North"]);
  expect(document.activeElement?.id).toBe("main-content");
});
