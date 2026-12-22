import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HelpRequest } from "@/lib/help-desk";
import { RequestEditor } from "./request-editor";

const confirmDiscard = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({
  confirmDiscardUnsavedChanges: confirmDiscard,
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("./request-form", () => ({
  RequestForm: ({
    id,
    onDirtyChange,
    onPendingChange,
    onBlockedChange,
  }: {
    id: string;
    onDirtyChange: (dirty: boolean) => void;
    onPendingChange: (pending: boolean) => void;
    onBlockedChange: (blocked: boolean) => void;
  }) => (
    <form id={id}>
      <label>
        Need
        <input onChange={() => onDirtyChange(true)} />
      </label>
      <button type="button" onClick={() => onPendingChange(true)}>
        Send pending
      </button>
      <button type="button" onClick={() => onBlockedChange(true)}>
        Block
      </button>
    </form>
  ),
}));
let root: Root, container: HTMLDivElement;
function Editor({ request }: { request?: HelpRequest }) {
  const [open, setOpen] = useState(true);
  return <RequestEditor open={open} onOpenChange={setOpen} onSaved={vi.fn()} request={request} />;
}
beforeEach(() => {
  confirmDiscard.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
it("keeps the draft when discarding is declined, then closes once it is accepted (H64)", async () => {
  await act(async () => root.render(<Editor />));
  await act(async () =>
    userEvent.type(getByRole(document.body, "textbox", { name: "Need" }), "Debug model"),
  );
  confirmDiscard.mockResolvedValueOnce(false);
  await act(async () => userEvent.click(getByRole(document.body, "button", { name: "close" })));
  expect(confirmDiscard).toHaveBeenLastCalledWith(true);
  expect((getByRole(document.body, "textbox", { name: "Need" }) as HTMLInputElement).value).toBe(
    "Debug model",
  );
  confirmDiscard.mockResolvedValueOnce(true);
  await act(async () => userEvent.click(getByRole(document.body, "button", { name: "close" })));
  expect(document.querySelector("[role=dialog]")).toBeNull();
});
it("does not dismiss an editor while its write is pending", async () => {
  await act(async () => root.render(<Editor />));
  await act(async () =>
    userEvent.click(getByRole(document.body, "button", { name: "Send pending" })),
  );
  await act(async () => userEvent.click(getByRole(document.body, "button", { name: "close" })));
  expect(getByRole(document.body, "dialog")).toBeDefined();
  expect(confirmDiscard).not.toHaveBeenCalled();
});
it("links the footer submit to the form and disables it while the form is blocked", async () => {
  await act(async () => root.render(<Editor />));
  const send = getByRole(document.body, "button", { name: "helpDeskSend" });
  expect(send.getAttribute("form")).toBe(document.querySelector("form")?.id);
  expect(send.hasAttribute("disabled")).toBe(false);
  await act(async () => userEvent.click(getByRole(document.body, "button", { name: "Block" })));
  expect(send.hasAttribute("disabled")).toBe(true);
});
it("states the queue consequence beside Save when editing, enabled only once changed (H64)", async () => {
  await act(async () => root.render(<Editor request={{ id: 1 } as HelpRequest} />));
  expect(getByRole(document.body, "dialog").textContent).toContain("helpDeskEditConfirm");
  const save = getByRole(document.body, "button", { name: "saveChanges" });
  expect(save.hasAttribute("disabled")).toBe(true);
  await act(async () => userEvent.type(getByRole(document.body, "textbox", { name: "Need" }), "x"));
  expect(save.hasAttribute("disabled")).toBe(false);
});
