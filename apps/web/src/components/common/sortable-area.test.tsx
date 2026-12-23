import { SortableContext } from "@dnd-kit/sortable";
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { DragHandle, SortableItem } from "./drag-handle";
import { SortableArea } from "./sortable-area";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

const list = (
  <SortableArea>
    <SortableContext items={["a", "b"]}>
      {["a", "b"].map((id) => (
        <SortableItem key={id} id={id}>
          {(drag) => <DragHandle {...drag} label={id} />}
        </SortableItem>
      ))}
    </SortableContext>
  </SortableArea>
);

afterEach(() => {
  document.body.replaceChildren();
});

// H72
it("announces a keyboard move in the reader's language", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(list));
  const handle = host.querySelector<HTMLButtonElement>('button[aria-label="a"]')!;
  expect(handle.getAttribute("aria-roledescription")).toBe("sortableRole");
  expect(document.getElementById(handle.getAttribute("aria-describedby")!)?.textContent).toBe(
    "sortableInstructions",
  );
  const live = () => host.querySelector("[aria-live]")?.textContent;
  const press = async (code: string) => {
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  handle.focus();
  await press("Space");
  expect(live()).toBe("sortableLifted");
  await press("Escape");
  expect(live()).toBe("sortableCancelled");
  await act(async () => root.unmount());
});

it("hydrates however many lists the server has rendered before", async () => {
  renderToString(list);
  const host = document.body.appendChild(document.createElement("div"));
  host.innerHTML = renderToString(list);
  const errors: unknown[] = [];
  const logged = vi.spyOn(console, "error").mockImplementation((...args) => errors.push(args));
  const root = await act(async () => hydrateRoot(host, list));
  expect(errors).toEqual([]);
  logged.mockRestore();
  await act(async () => root.unmount());
});
