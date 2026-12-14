import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordExitModal } from "./overview/record-exit-modal";
import { RemoveBadge } from "./presence/[userId]/remove-badge";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const api = vi.hoisted(() => ({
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

describe("badge removal (H23)", () => {
  const accredited = { ...person, alreadyAccredited: true, currentBadge: "B-1" };
  const confirmRemoval = async () => {
    const user = userEvent.setup();
    await user.click(button("removeBadge"));
    expect(api.removeBadge).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await user.click(
      [...dialog.querySelectorAll("button")].find((item) => item.textContent === "removeBadge")!,
    );
  };

  it("removes a badge only after confirmation", async () => {
    const onRemoved = vi.fn();
    await render(<RemoveBadge person={accredited} onRemoved={onRemoved} />);
    await confirmRemoval();
    expect(api.removeBadge).toHaveBeenCalledWith({ userId: 7 });
    await waitFor(() => expect(onRemoved).toHaveBeenCalled());
  });

  it("shows why a removal was rejected", async () => {
    api.removeBadge.mockRejectedValue(new Error("nope"));
    await render(<RemoveBadge person={accredited} onRemoved={vi.fn()} />);
    await confirmRemoval();
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  });

  it("offers no way to link a badge", async () => {
    await render(<RemoveBadge person={person} onRemoved={vi.fn()} />);
    expect(container.querySelectorAll("button, input")).toHaveLength(0);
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
