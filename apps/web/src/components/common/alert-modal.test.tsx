import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AlertModal } from "./alert-modal";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("keeps Cancel enabled while the confirmation is disabled", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <AlertModal
        open
        title="Return"
        description="Say why"
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        confirmDisabled
        onConfirm={() => undefined}
      />,
    );
  });
  const button = (name: string) =>
    [...document.querySelectorAll("button")].find((node) => node.textContent === name);
  expect(button("Confirm")?.disabled).toBe(true);
  expect(button("Cancel")?.disabled).toBe(false);
  await act(async () => root.unmount());
  container.remove();
});

it.each([
  false,
  true,
])("treats a backdrop click as cancellation unless pending=%s", async (pending) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();
  await act(async () => {
    root.render(
      <AlertModal
        open
        title="Confirm"
        description="Check"
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        pending={pending}
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
      />,
    );
  });
  const overlay = document.querySelector<HTMLElement>('[data-slot="alert-dialog-overlay"]');
  expect(overlay).not.toBeNull();
  await act(async () => overlay?.click());
  expect(onOpenChange).toHaveBeenCalledTimes(pending ? 0 : 1);
  if (!pending) expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(onConfirm).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  container.remove();
});

it("opens from its trigger when the caller only listens to onOpenChange", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onOpenChange = vi.fn();
  await act(async () => {
    root.render(
      <AlertModal
        trigger={<button type="button">Delete</button>}
        title="Delete room"
        description="It cannot be undone"
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        onOpenChange={onOpenChange}
        onConfirm={() => undefined}
      />,
    );
  });
  await act(async () => container.querySelector("button")?.click());
  expect(onOpenChange).toHaveBeenCalledWith(true);
  expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  await act(async () => root.unmount());
  container.remove();
});
