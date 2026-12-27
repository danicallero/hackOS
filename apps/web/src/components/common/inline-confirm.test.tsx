import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineConfirm } from "./inline-confirm";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function button(name: string) {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === name,
  );
  if (!match) throw new Error(`No button ${name}`);
  return match;
}

describe("InlineConfirm", () => {
  it("names the group, focuses Cancel and reports each choice", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    act(() =>
      root.render(
        <InlineConfirm
          title="Revoke spot"
          description="The applicant is notified."
          cancelLabel="Cancel"
          confirmLabel="Revoke spot"
          destructive
          onCancel={onCancel}
          onConfirm={onConfirm}
        />,
      ),
    );

    expect(container.querySelector("section[aria-label]")?.getAttribute("aria-label")).toBe(
      "Revoke spot",
    );
    expect(document.activeElement).toBe(button("Cancel"));
    // Focus arrives programmatically, which browsers do not mark :focus-visible.
    expect(button("Cancel").hasAttribute("data-focus-visible")).toBe(true);
    // It may open under the pointer that asked for it: no hover colour until it moves.
    expect(button("Revoke spot").getAttribute("data-hover-armed")).toBe("false");

    act(() => button("Cancel").click());
    expect(onCancel).toHaveBeenCalledTimes(1);

    const confirm = container.querySelectorAll("button")[1];
    act(() => confirm?.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cannot be cancelled or confirmed twice while pending", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    act(() =>
      root.render(
        <InlineConfirm
          title="Send the merge proposal?"
          description="Both addresses get an email."
          cancelLabel="Cancel"
          confirmLabel="Send"
          pending
          onCancel={onCancel}
          onConfirm={onConfirm}
        />,
      ),
    );

    const [cancel, confirm] = container.querySelectorAll("button");
    expect(cancel?.disabled).toBe(true);
    expect(confirm?.getAttribute("aria-disabled")).toBe("true");
    act(() => {
      cancel?.click();
      confirm?.click();
    });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps its geometry hidden and takes no focus while inactive", () => {
    act(() =>
      root.render(
        <InlineConfirm
          title="Send the merge proposal?"
          description="Both addresses get an email."
          cancelLabel="Cancel"
          confirmLabel="Send"
          variant="bar"
          active={false}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
        />,
      ),
    );

    const section = container.querySelector("section");
    expect(section?.hasAttribute("inert")).toBe(true);
    expect(section?.getAttribute("aria-label")).toBeNull();
    expect(section?.className).toContain("invisible");
    expect(document.activeElement).not.toBe(button("Cancel"));
  });

  // H72
  function Replaced() {
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);
    return (
      <div>
        <a href="/other">Before</a>
        {open ? (
          <InlineConfirm
            title="Delete room"
            description="Its queue is deleted too."
            cancelLabel="Cancel"
            confirmLabel="Delete"
            onCancel={close}
            onConfirm={close}
          />
        ) : (
          <button type="button" onClick={() => setOpen(true)}>
            Delete room
          </button>
        )}
      </div>
    );
  }

  function Swapped() {
    const [open, setOpen] = useState(false);
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}>
          Send proposal
        </button>
        <InlineConfirm
          active={open}
          title="Send the proposal?"
          description="Both addresses get an email."
          cancelLabel="Cancel"
          confirmLabel="Send"
          onCancel={() => setOpen(false)}
          onConfirm={() => setOpen(false)}
        />
      </div>
    );
  }

  const openFrom = (name: string) => {
    button(name).focus();
    act(() => button(name).click());
    expect(document.activeElement).toBe(button("Cancel"));
  };

  it.each(["Cancel", "Delete"])("returns focus to the control it replaced after %s", (choice) => {
    act(() => root.render(<Replaced />));
    openFrom("Delete room");
    act(() => button(choice).click());
    expect(document.activeElement).toBe(button("Delete room"));
  });

  it("returns focus to a control that stayed in place", () => {
    act(() => root.render(<Swapped />));
    openFrom("Send proposal");
    act(() => button("Cancel").click());
    expect(document.activeElement).toBe(button("Send proposal"));
  });

  it("cancels on Escape before the overlay that holds it", () => {
    const host = vi.fn();
    document.addEventListener("keydown", host, true);
    act(() => root.render(<Replaced />));
    openFrom("Delete room");
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    document.removeEventListener("keydown", host, true);
    expect(host).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Delete room"));
  });

  it("leaves focus where the caller moved it", () => {
    act(() =>
      root.render(
        <>
          <input aria-label="Reason" />
          <Replaced />
        </>,
      ),
    );
    openFrom("Delete room");
    const field = container.querySelector("input");
    act(() => {
      field?.focus();
      button("Cancel").click();
    });
    expect(document.activeElement).toBe(field);
  });
});
