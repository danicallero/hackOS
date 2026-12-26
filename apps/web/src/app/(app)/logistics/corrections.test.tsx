import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ApiError } from "@/lib/api";
import type { AccreditationLookup } from "@/lib/logistics";
import { useBadgeActions } from "../users/[id]/badge-actions";
import { RecordExitModal } from "../users/views/record-exit-modal";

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

function BadgeActions(props: { person: AccreditationLookup; onChanged: () => void }) {
  const badge = useBadgeActions(props.person, props.onChanged);
  return (
    <>
      {badge.primary}
      {badge.menuItems && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button">badge</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>{badge.menuItems}</DropdownMenuContent>
        </DropdownMenu>
      )}
      {badge.dialogs}
    </>
  );
}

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
  const accredited = { ...person, alreadyAccredited: true, currentBadge: "B-1" };
  const confirmRemoval = async () => {
    const user = userEvent.setup();
    await user.click(button("badge"));
    await user.click(screen.getByRole("menuitem", { name: "removeBadge" }));
    expect(api.removeBadge).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await user.click(
      [...dialog.querySelectorAll("button")].find((item) => item.textContent === "removeBadge")!,
    );
  };

  it("removes a badge only after confirmation", async () => {
    const onRemoved = vi.fn();
    await render(<BadgeActions person={accredited} onChanged={onRemoved} />);
    await confirmRemoval();
    expect(api.removeBadge).toHaveBeenCalledWith({ userId: 7 });
    await waitFor(() => expect(onRemoved).toHaveBeenCalled());
  });

  it("shows why a removal was rejected", async () => {
    api.removeBadge.mockRejectedValue(new ApiError(403, "forbidden", "Forbidden"));
    await render(<BadgeActions person={accredited} onChanged={vi.fn()} />);
    await confirmRemoval();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("apiErrorForbidden"));
  });

  it("assigns a typed code to someone without a badge", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    await render(<BadgeActions person={person} onChanged={onChanged} />);
    await user.click(button("assignBadgeAction"));
    await user.type(screen.getByLabelText(/^badgeIdLabel/), " B-1 {Enter}");
    expect(api.checkInUser).toHaveBeenCalledWith({ userId: 7, badgeId: "B-1", method: "manual" });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("replaces a badge with a typed code", async () => {
    const user = userEvent.setup();
    await render(<BadgeActions person={accredited} onChanged={vi.fn()} />);
    await user.click(button("badge"));
    await user.click(screen.getByRole("menuitem", { name: "rotateBadge" }));
    await user.type(screen.getByLabelText(/^badgeIdLabel/), "B-2{Enter}");
    expect(api.rotate).toHaveBeenCalledWith({
      userId: 7,
      currentBadgeId: accredited.currentBadge,
      newBadgeId: "B-2",
    });
  });
});

describe("pending-exit record (H24, H54)", () => {
  const submit = async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    await render(<RecordExitModal open onClose={vi.fn()} onSaved={onSaved} />);
    await user.type(screen.getByLabelText(/^badgeIdLabel/), "B-9");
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
