import { act } from "react";
import { expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { Modal } from "./modal";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));

const dom = setupReactRoot();

it("keeps a floating review dialog open when focus lands behind it (H13)", async () => {
  const onOpenChange = vi.fn();
  await act(async () => {
    dom.root.render(
      <>
        <input aria-label="Background search" />
        <Modal
          open
          onOpenChange={onOpenChange}
          title="Applicant"
          floatingContent={<div data-dialog-floating>Viewer</div>}
          floatingFocus
        >
          <button type="button">Inside</button>
        </Modal>
      </>,
    );
  });

  const background = dom.container.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    background.focus();
    background.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });

  expect(onOpenChange).not.toHaveBeenCalledWith(false);
  expect(document.querySelector("[role=dialog]")).not.toBeNull();

  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(onOpenChange).toHaveBeenCalledWith(false);
});
