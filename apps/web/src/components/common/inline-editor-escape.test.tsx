import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeAll, expect, it, vi } from "vitest";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { setupReactRoot } from "@/test/react-root";
import { InlineTextCell } from "./editable-cells";
import { PropertyList, TextProperty } from "./property-list";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dom = setupReactRoot();

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function Panel({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle>Panel</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}

const save = vi.fn(async () => true);

it.each([
  [
    "a cell",
    <InlineTextCell
      key="cell"
      framed
      grid="panel"
      fieldLabel="Name"
      value="Ana"
      errorMessage="failed"
      errorTitle="title"
      onSave={save}
    />,
  ],
  [
    "a property",
    <PropertyList key="property" title="Details">
      <TextProperty label="Name" value="Ana" onSave={save} />
    </PropertyList>,
  ],
])("Escape cancels %s and leaves its panel open; the next one closes it", async (_, editor) => {
  const user = userEvent.setup();
  await act(async () => dom.root.render(<Panel>{editor}</Panel>));
  const value = [...document.querySelectorAll("button")].find((b) => b.textContent === "Ana")!;
  await act(async () => user.click(value));
  await act(async () => user.keyboard("!{Escape}"));
  expect(document.querySelector("[role=dialog] input")).toBeNull();
  expect(document.querySelector("[role=dialog]")?.textContent).toContain("Ana");
  expect(save).not.toHaveBeenCalled();
  await act(async () => user.keyboard("{Escape}"));
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});
