import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordExitModal } from "./overview/record-exit-modal";
import { BadgeForm } from "./presence/[userId]/badge-form";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const api = vi.hoisted(() => ({
  checkInUser: vi.fn(),
  rotate: vi.fn(),
  removeBadge: vi.fn(),
  presenceLookup: vi.fn(),
  presenceScan: vi.fn(),
}));

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/lib/logistics", () => ({ logisticsApi: api, personName: () => "Ada" }));

const person = {
  userId: 7,
  name: "Ada",
  surname: null,
  intolerances: [],
  foodIntoleranceNotes: null,
  notes: null,
  email: null,
  dni: null,
  shirtSize: null,
  confirmed: true,
  hasEventAccess: true,
  hasTicket: true,
  alreadyAccredited: false,
  currentBadge: null,
};

let container: HTMLDivElement;
let root: Root;
const render = (node: React.ReactNode) => act(async () => root.render(node));
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue({});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("badge corrections (H22, H23)", () => {
  it("assigns a badge to someone who has none", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    await render(<BadgeForm person={person} onChanged={onChanged} />);
    await user.type(screen.getByLabelText("badgeIdLabel"), " B-1 ");
    await user.click(button("assignBadgeAction"));
    expect(api.checkInUser).toHaveBeenCalledWith({ userId: 7, badgeId: "B-1", method: "manual" });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("needs a reason to replace or remove a badge", async () => {
    const user = userEvent.setup();
    const accredited = { ...person, alreadyAccredited: true, currentBadge: "B-1" };
    await render(<BadgeForm person={accredited} onChanged={vi.fn()} />);
    await user.type(screen.getByLabelText("newBadgeLabel"), "B-2");
    expect(button("rotateBadge").disabled).toBe(true);
    expect(button("removeBadge").disabled).toBe(true);
    await user.type(screen.getByLabelText("reasonLabel"), "lost");
    await user.click(button("rotateBadge"));
    expect(api.rotate).toHaveBeenCalledWith({ userId: 7, newBadgeId: "B-2", reason: "lost" });
  });

  it("removes a badge only after confirmation and shows a rejection", async () => {
    const user = userEvent.setup();
    api.removeBadge.mockRejectedValue(new Error("nope"));
    const accredited = { ...person, alreadyAccredited: true, currentBadge: "B-1" };
    await render(<BadgeForm person={accredited} onChanged={vi.fn()} />);
    await user.type(screen.getByLabelText("reasonLabel"), "wrong person");
    await user.click(button("removeBadge"));
    expect(api.removeBadge).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await user.click(
      [...dialog.querySelectorAll("button")].find((item) => item.textContent === "removeBadge")!,
    );
    expect(api.removeBadge).toHaveBeenCalledWith({ userId: 7, reason: "wrong person" });
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  });
});

describe("pending-exit record (H24, H54)", () => {
  const submit = async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    await render(<RecordExitModal onClose={vi.fn()} onSaved={onSaved} />);
    await user.type(screen.getByLabelText("badgeIdLabel"), "B-9");
    await user.click(button("registerExit"));
    return onSaved;
  };

  it("records the exit of a badge waiting to leave", async () => {
    api.presenceLookup.mockResolvedValue({ badgeId: "B-9", pendingExit: true });
    const onSaved = await submit();
    expect(api.presenceScan).toHaveBeenCalledWith({ badgeId: "B-9", kind: "out" });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("refuses any other badge", async () => {
    api.presenceLookup.mockResolvedValue({ badgeId: "B-9" });
    await submit();
    expect(api.presenceScan).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("badgeNotPendingExit");
  });
});
