import { getByLabelText, getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { HelpRequest } from "@/lib/help-desk";
import { RequestForm } from "./request-form";

vi.mock("@/lib/api", () => ({ api: { patch: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: (key: string[]) => ({
    data:
      key[1] === "challenges"
        ? { challenges: [{ id: 5, name: "AI", mine: true }] }
        : { projects: [] },
    loading: false,
  }),
}));
vi.mock("@/components/help-desk/shared", () => ({
  HelpdeskError: () => null,
  TopicsPicker: () => <span>Topics</span>,
}));
const request = {
  id: 12,
  topics: [{ id: 3, name: "Frontend" }],
  other: false,
  challenge: { id: 5, name: "AI" },
  preferSponsor: true,
  description: "  Debug a model  ",
  location: "  Table 9  ",
} as HelpRequest;
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
function renderForm(onSaved = vi.fn()) {
  return act(async () =>
    root.render(
      <>
        <RequestForm id="help-form" request={request} onSaved={onSaved} />
        <button type="submit" form="help-form">
          saveChanges
        </button>
      </>,
    ),
  );
}
describe("request editing (H64/H65)", () => {
  it("saves an edit directly and retains challenge sponsor preference", async () => {
    const onSaved = vi.fn();
    let complete: (value: unknown) => void = () => {};
    vi.mocked(api.patch).mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    await renderForm(onSaved);
    await act(async () =>
      userEvent.type(getByLabelText(container, /^helpDeskDescription/), " now"),
    );
    await act(async () => userEvent.click(getByRole(container, "button", { name: "saveChanges" })));
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(api.patch).toHaveBeenCalledExactlyOnceWith("/api/helpdesk/requests/12", {
      topicIds: [3],
      other: false,
      challengeId: 5,
      preferSponsor: true,
      description: "Debug a model   now",
      location: "Table 9",
    });
    expect(container.querySelector('[role="combobox"]')?.hasAttribute("disabled")).toBe(true);
    await act(async () => userEvent.click(getByRole(container, "button", { name: "saveChanges" })));
    expect(api.patch).toHaveBeenCalledOnce();
    await act(async () => complete({}));
    expect(onSaved).toHaveBeenCalledOnce();
  });
  it("does not move an unchanged edit to the end of the queue", async () => {
    await renderForm();
    await act(async () => userEvent.click(getByRole(container, "button", { name: "saveChanges" })));
    expect(api.patch).not.toHaveBeenCalled();
  });
  it("clears sponsor preference when the challenge is removed", async () => {
    vi.mocked(api.patch).mockResolvedValue({});
    await renderForm();
    await act(async () =>
      userEvent.click(getByRole(container, "combobox", { name: "helpDeskChallenge" })),
    );
    await act(async () =>
      userEvent.click(getByRole(document.body, "option", { name: "helpDeskNoChallenge" })),
    );
    const preference = getByRole(container, "checkbox");
    expect(preference.getAttribute("aria-checked")).toBe("false");
    expect(preference.hasAttribute("disabled")).toBe(true);
    await act(async () => userEvent.click(getByRole(container, "button", { name: "saveChanges" })));
    expect(api.patch).toHaveBeenCalledWith(
      "/api/helpdesk/requests/12",
      expect.objectContaining({ challengeId: null, preferSponsor: false }),
    );
    expect(api.post).not.toHaveBeenCalled();
  });
});
