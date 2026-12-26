import { getByRole, getByText, queryByRole, queryByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { DISCARD_CONFIRMATION_EVENT } from "@/hooks/use-unsaved-changes-guard";
import { resetServerStateForTests } from "@/lib/server-state";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";

/** What the tests of the campaign's editors do on the page. Call it at the top of a file. */
export function setupEditorPage() {
  const dom = setupReactRoot();
  /** `discard` is what the person answers when a change would be lost. */
  const person = { user: userEvent.setup(), discard: true };
  const onDiscard = (event: Event) =>
    (event as CustomEvent<(ok: boolean) => void>).detail(person.discard);

  beforeEach(() => {
    stubRadixPointerMethods();
    window.sessionStorage.clear();
    resetServerStateForTests();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    URL.createObjectURL = vi.fn(() => "blob:made-up");
    URL.revokeObjectURL = vi.fn();
    window.addEventListener(DISCARD_CONFIRMATION_EVENT, onDiscard);
    Object.assign(person, { user: userEvent.setup(), discard: true });
  });
  afterEach(() => {
    window.removeEventListener(DISCARD_CONFIRMATION_EVENT, onDiscard);
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  const button = (name: string | RegExp) => getByRole(document.body, "button", { name });
  const input = (name: string) =>
    getByRole(document.body, "textbox", { name: new RegExp(`^${name}`) }) as HTMLInputElement;
  const saveButton = () => document.querySelector("[data-shortcut-save]") as HTMLButtonElement;
  return {
    dom,
    person,
    button,
    input,
    saveButton,
    render: (element: ReactNode) => act(async () => dom.root.render(element)),
    noButton: (name: string | RegExp) =>
      expect(queryByRole(document.body, "button", { name })).toBeNull(),
    press: (name: string | RegExp) => act(async () => person.user.click(button(name))),
    choose: (role: string, name: string | RegExp) =>
      act(async () => person.user.click(getByRole(document.body, role, { name }))),
    shows: (content: string | RegExp) => expect(getByText(document.body, content)).toBeTruthy(),
    hides: (content: string | RegExp) => expect(queryByText(document.body, content)).toBeNull(),
    save: () => act(async () => person.user.click(saveButton())),
    write: async (name: string, value: string) => {
      await act(async () => person.user.clear(input(name)));
      await act(async () => person.user.type(input(name), value));
    },
  };
}
