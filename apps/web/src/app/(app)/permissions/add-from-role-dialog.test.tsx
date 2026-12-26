import userEvent from "@testing-library/user-event";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoleSummary } from "@/lib/types";
import { setupReactRoot } from "@/test/react-root";
import { AddFromRoleDialog } from "./add-from-role-dialog";

const t = (key: string, values: Record<string, unknown> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

const dom = setupReactRoot();
const role = (id: number, name: string, memberIds: number[]): RoleSummary => ({
  id,
  name,
  position: id,
  isVisible: true,
  eventAccess: true,
  isProtected: false,
  isSeeded: true,
  capabilities: [],
  memberIds,
  deletedAt: null,
});
const reviewers = role(1, "Reviewers", [7]);
const organizers = role(2, "Organizers", [7, 8, 9]);

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLElement;

/** H8 */
describe("AddFromRoleDialog", () => {
  const onAdd = vi.fn<(sourceRoleId: number) => Promise<boolean>>();
  const onOpenChange = vi.fn();

  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture ??= () => false;
    HTMLElement.prototype.scrollIntoView ??= () => undefined;
    onAdd.mockReset();
    onOpenChange.mockReset();
    act(() =>
      dom.root.render(
        <AddFromRoleDialog
          role={reviewers}
          roles={[reviewers, organizers, role(3, "Nobody", [])]}
          users={new Map()}
          open
          onOpenChange={onOpenChange}
          onAdd={onAdd}
        />,
      ),
    );
  });

  async function choose() {
    await act(() => userEvent.click(document.querySelector("[role=combobox]") as HTMLElement));
    const options = [...document.querySelectorAll<HTMLElement>("[role=option]")];
    expect(options.map((option) => option.textContent)).toEqual(["Organizers3"]);
    await act(() => userEvent.click(options[0]));
  }

  it("says how many people are missing it before adding them", async () => {
    onAdd.mockResolvedValue(true);
    await choose();
    expect(document.body.textContent).toContain("addFromRolePeopleOther 2 Reviewers");
    await act(() => userEvent.click(button("addAction")));
    expect(onAdd).toHaveBeenCalledWith(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks for a role, and stays open when it fails", async () => {
    await act(() => userEvent.click(button("addAction")));
    expect(onAdd).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("fieldRequired");
    onAdd.mockResolvedValue(false);
    await choose();
    await act(() => userEvent.click(button("addAction")));
    expect(onAdd).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
