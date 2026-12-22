import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UsersActions } from "./users-actions";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/components/exports/user-roster-export-panel", () => ({
  UserRosterExportPanel: () => null,
}));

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

async function openMenu() {
  const user = userEvent.setup();
  await act(async () => user.click(getByRole(container, "button", { name: "moreActions" })));
  return user;
}

it("folds Invite into the one header menu on a phone (H10)", async () => {
  const onInvite = vi.fn();
  await act(async () => root.render(<UsersActions users={[]} onInvite={onInvite} />));
  const user = await openMenu();
  await act(async () => user.click(getByRole(document.body, "menuitem", { name: "inviteUser" })));
  expect(onInvite).toHaveBeenCalledOnce();
});

it("leaves Invite to its own button on wider screens", async () => {
  await act(async () => root.render(<UsersActions users={[]} />));
  await openMenu();
  expect(queryByRole(document.body, "menuitem", { name: "inviteUser" })).toBeNull();
  expect(getByRole(document.body, "menuitem", { name: "export" })).toBeTruthy();
});

it("opens review accounts as their own page", async () => {
  await act(async () => root.render(<UsersActions users={[]} />));
  await openMenu();
  expect(
    getByRole(document.body, "menuitem", { name: "reviewFixturesButton" }).getAttribute("href"),
  ).toBe("/users/review-accounts");
});
