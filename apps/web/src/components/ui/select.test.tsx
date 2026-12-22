import userEvent from "@testing-library/user-event";
import { act } from "react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Sheet, SheetContent } from "./sheet";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));


function NestedSelect() {
  const [dialogOpen, setDialogOpen] = useState(true);

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen} modal={false}>
      <DialogContent showCloseButton={false}>
        <DialogTitle>Review application</DialogTitle>
        <DialogDescription>Review controls</DialogDescription>
        <Select defaultValue="one">
          <SelectTrigger aria-label="Choice">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="one">One</SelectItem>
            <SelectItem value="two">Two</SelectItem>
          </SelectContent>
        </Select>
      </DialogContent>
    </Dialog>
  );
}

function NestedSidePanelSelect() {
  return (
    <Sheet open modal={false}>
      <SheetContent showCloseButton={false}>
        <Select defaultValue="hidden">
          <SelectTrigger aria-label="Visibility">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hidden">Hidden</SelectItem>
            <SelectItem value="visible">Visible</SelectItem>
          </SelectContent>
        </Select>
      </SheetContent>
    </Sheet>
  );
}

describe("Select nested in an overlay", () => {
  const dom = setupReactRoot();

  beforeEach(() => {
    stubRadixPointerMethods();
  });


  it("keeps the parent dialog focused and clickable while open", async () => {
    act(() => dom.root.render(<NestedSelect />));

    const user = userEvent.setup();
    const trigger = document.querySelector('[data-slot="select-trigger"]') as HTMLButtonElement;

    await act(async () => user.click(trigger));

    const dialogContent = document.querySelector('[data-slot="dialog-content"]');
    const portalContainer = document.querySelector('[data-slot="dialog-portal-container"]');
    const selectContent = document.querySelector('[data-slot="select-content"]');

    expect(dialogContent).not.toBeNull();
    expect(portalContainer).not.toBeNull();
    expect(selectContent).not.toBeNull();
    expect(portalContainer?.contains(selectContent)).toBe(true);
    expect(selectContent?.className).toContain("pointer-events-auto");
    expect(dialogContent?.contains(document.activeElement)).toBe(true);
    expect(trigger.style.pointerEvents).toBe("auto");

    await act(async () => user.click(trigger));

    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="select-content"][data-state="open"]')).toBeNull();
  });

  it("renders a side-panel select in its dedicated overlay layer", async () => {
    act(() => dom.root.render(<NestedSidePanelSelect />));

    const user = userEvent.setup();
    const trigger = document.querySelector('[data-slot="select-trigger"]') as HTMLButtonElement;

    await act(async () => user.click(trigger));

    const sheetContent = document.querySelector('[data-slot="sheet-content"]');
    const portalContainer = document.querySelector('[data-slot="sheet-portal-container"]');
    const selectContent = document.querySelector('[data-slot="select-content"]');

    expect(sheetContent).not.toBeNull();
    expect(portalContainer).not.toBeNull();
    expect(selectContent).not.toBeNull();
    expect(portalContainer?.contains(selectContent)).toBe(true);
    expect(sheetContent?.contains(selectContent)).toBe(true);
  });
});
