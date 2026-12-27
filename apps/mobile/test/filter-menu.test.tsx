jest.mock("@/components/native-filter-menu", () =>
  jest.requireActual("@/components/native-filter-menu.tsx"),
);

import { fireEvent, render } from "@testing-library/react-native";
import { useState } from "react";
import { FilterMenu } from "@/components/filter-menu";
import { filterBarItems } from "@/lib/pane-header-items";
import { countIn, parse } from "./source-files";

jest.mock("@/components/glass-view", () => ({
  GlassView: require("react-native").View,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/theme/colors", () => ({ colors: {} }));

it("keeps multiple choices selected in the same open menu until dismissed", async () => {
  function Example() {
    const [selected, setSelected] = useState<string[]>([]);
    return (
      <FilterMenu
        accessibilityLabel="Filter"
        active={selected.length > 0}
        items={[
          { id: "all", label: "All", selected: selected.length === 0 },
          ...["Meals", "Talks"].map((id) => ({
            id,
            label: id,
            section: "Kind",
            selected: selected.includes(id),
          })),
        ]}
        onSelect={(id) =>
          setSelected((current) =>
            id === "all"
              ? []
              : current.includes(id)
                ? current.filter((value) => value !== id)
                : [...current, id],
          )
        }
      />
    );
  }
  const view = await render(<Example />);
  await fireEvent.press(view.getByRole("button", { name: "Filter" }));
  expect(view.getByRole("header", { name: "Kind" })).toBeTruthy();
  await fireEvent.press(view.getByRole("menuitem", { name: "Meals" }));
  await fireEvent.press(view.getByRole("menuitem", { name: "Talks" }));
  expect(view.getByRole("menuitem", { name: "Meals" }).props.accessibilityState.selected).toBe(
    true,
  );
  expect(view.getByRole("menuitem", { name: "Talks" }).props.accessibilityState.selected).toBe(
    true,
  );
  await fireEvent.press(view.getByRole("menuitem", { name: "All" }));
  expect(view.getByRole("menuitem", { name: "Meals" }).props.accessibilityState.selected).toBe(
    false,
  );
  expect(view.getByRole("menuitem", { name: "Talks" }).props.accessibilityState.selected).toBe(
    false,
  );
  await fireEvent.press(view.getByRole("button", { name: "close" }));
  expect(view.queryByRole("menuitem", { name: "Meals" })).toBeNull();
});

describe("a filter with fewer than two options (H55)", () => {
  const all = { id: "all", label: "All", selected: true };
  const meals = { id: "meals", label: "Meals", selected: false };
  const props = { accessibilityLabel: "Filter", active: false };

  it("is one press, which says what it filters and whether it is on", async () => {
    const onSelect = jest.fn();
    const view = await render(<FilterMenu {...props} items={[all, meals]} onSelect={onSelect} />);
    await fireEvent.press(view.getByRole("button", { name: "Filter, Meals" }));
    expect(onSelect).toHaveBeenCalledWith("meals");
    expect(view.queryByRole("menuitem")).toBeNull();
    await view.rerender(
      <FilterMenu
        {...props}
        active
        items={[
          { ...all, selected: false },
          { ...meals, selected: true },
        ]}
        onSelect={onSelect}
      />,
    );
    expect(view.getByRole("button", { name: "Filter, Meals" })).toBeSelected();
  });

  it("is not there when it would filter nothing, unless one is still on", async () => {
    const view = await render(<FilterMenu {...props} items={[all]} onSelect={jest.fn()} />);
    expect(view.queryByRole("button")).toBeNull();
    await view.rerender(<FilterMenu {...props} active items={[all]} onSelect={jest.fn()} />);
    expect(view.getByRole("button", { name: "Filter" })).toBeTruthy();
  });

  it("follows the same rule in the bar of a pane", () => {
    const onSelect = jest.fn();
    const items = (rows: (typeof all)[]) => filterBarItems({ ...props, items: rows, onSelect });
    expect(items([all])).toEqual([]);
    expect(items([all, meals, { ...meals, id: "talks" }])[0]).toMatchObject({ type: "menu" });
    const [button] = items([all, meals]);
    expect(button).toMatchObject({ type: "button", label: "Filter, Meals", selected: false });
    if (button?.type === "button") button.onPress();
    expect(onSelect).toHaveBeenCalledWith("meals");
  });

  it("is decided in one place: no screen draws the menu by itself", () => {
    const direct = (tree: { text: string }) =>
      (tree.text.match(/\b(NativeFilterMenu|filterMenuBarItem|AndroidFilterMenu)\b/g) ?? []).length;
    expect(Object.keys(countIn(["app", "components"], direct)).sort()).toEqual([
      "components/filter-menu.tsx",
      "components/header-actions.tsx",
      "components/native-filter-menu.ios.tsx",
      "components/native-filter-menu.tsx",
      "components/native-ui.tsx",
    ]);
    expect(direct(parse("filterMenuBarItem(filter)"))).toBe(1);
  });
});
