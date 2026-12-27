import { fireEvent, screen } from "@testing-library/react-native";
import { createRef, type ReactElement } from "react";
import { StyleSheet, Text, type View } from "react-native";
import { renderMobile } from "./render";

type MockProps = Record<string, unknown> & { children?: unknown };

let mockGlass = false;
const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({ useNavigation: () => ({ setOptions: mockSetOptions }) }));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children, style }: MockProps) => {
    const { View: MockView } = jest.requireActual("react-native");
    return (
      <MockView testID="surface" style={style}>
        {children}
      </MockView>
    );
  },
  isRealLiquidGlassAvailable: () => mockGlass,
}));
jest.mock("@expo/ui/swift-ui", () => {
  const within = ({ children, label }: MockProps) => label ?? children ?? null;
  return { Host: within, Menu: within, RNHostView: within, Section: within, Toggle: () => null };
});
jest.mock("@expo/ui/swift-ui/modifiers", () => ({ menuActionDismissBehavior: () => ({}) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

import { HeaderActions } from "@/components/header-actions";

beforeEach(() => {
  mockSetOptions.mockClear();
  mockGlass = false;
});

function Bar({ children }: { children: ReactElement }) {
  return children;
}

async function renderBar(element: ReactElement) {
  await renderMobile(element);
  if (mockGlass) return;
  const options = mockSetOptions.mock.calls.at(-1)?.[0];
  await renderMobile(
    <>
      {options.headerLeft ? <Bar>{options.headerLeft()}</Bar> : null}
      {options.headerRight ? <Bar>{options.headerRight()}</Bar> : null}
    </>,
  );
}

describe.each([
  ["glass bar", true],
  ["drawn bar", false],
] as const)("header actions on a %s (H55, #1935)", (_name, glass) => {
  it("offers every button by name, and only those that apply", async () => {
    mockGlass = glass;
    const close = jest.fn();
    const save = jest.fn();
    await renderBar(
      <HeaderActions
        left={[{ icon: "xmark", label: "Close", onPress: close }]}
        right={[
          false,
          { icon: "checkmark", label: "Save", prominent: true, disabled: true, onPress: save },
        ]}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps a control of the screen's own", async () => {
    mockGlass = glass;
    await renderBar(<HeaderActions right={[{ id: "filter", control: <Text>Filter</Text> }]} />);
    expect(screen.getByText("Filter")).toBeTruthy();
  });
});

it("gives a glass bar a filter iOS can fold, and keeps it open between choices (#1989)", async () => {
  mockGlass = true;
  const onSelect = jest.fn();
  await renderBar(
    <HeaderActions
      right={[
        {
          filter: {
            accessibilityLabel: "Filter",
            active: true,
            items: [
              { id: "all", label: "All", selected: false },
              { id: "meals", label: "Meals", section: "Kind", selected: true },
              { id: "talks", label: "Talks", section: "Kind", selected: false },
            ],
            onSelect,
          },
        },
      ]}
    />,
  );
  expect(screen.getByLabelText("Filter")).toContainElement(screen.getByText("Filter"));
  const meals = screen.getByRole("menuitem", { name: "Meals" });
  expect(meals.props).toMatchObject({ isOn: true, unstable_keepPresented: true });
  await fireEvent.press(meals);
  expect(onSelect).toHaveBeenCalledWith("meals");
});

it("puts a section of choices first, as wide buttons without a title (H55)", async () => {
  mockGlass = true;
  await renderBar(
    <HeaderActions
      right={[
        {
          filter: {
            accessibilityLabel: "Filter",
            active: false,
            items: [
              { id: "new", label: "Newest", submenu: "Sort", selected: false },
              { id: "old", label: "Oldest", submenu: "Sort", selected: true },
              { id: "none", label: "No groups", section: "Group", choice: true, selected: true },
              { id: "role", label: "By role", section: "Group", choice: true, selected: false },
              { id: "meals", label: "Meals", section: "Kind", selected: false },
            ],
            onSelect: jest.fn(),
          },
        },
      ]}
    />,
  );
  const rows = screen.getAllByRole("menuitem");
  expect(rows.map((row) => row.props.isOn)).toEqual([true, false, false, true, false]);
  const [grouped] = rows;
  expect(grouped?.parent?.props).toMatchObject({ elementSize: "medium", inline: true, title: "" });
  expect(rows.at(-1)?.parent?.props).toMatchObject({ inline: true, title: "Kind" });
  expect(rows.at(-1)?.parent?.props.elementSize).toBeUndefined();
});

it("draws the filter and the buttons beside it at one size (H59, #1935)", async () => {
  await renderBar(
    <HeaderActions
      right={[
        {
          filter: {
            accessibilityLabel: "Filter",
            active: false,
            items: ["Meals", "Talks"].map((id) => ({ id, label: id, selected: false })),
            onSelect: jest.fn(),
          },
        },
        { icon: "plus", label: "Add", onPress: jest.fn() },
      ]}
    />,
  );
  const [filter, button] = screen
    .getAllByTestId("surface")
    .map((surface) => StyleSheet.flatten(surface.props.style));
  expect(filter).toMatchObject({ height: button?.height, width: button?.width });
  expect(button?.height).toBe(44);
});

it.each([
  true,
  false,
])("makes one press of a filter with a single option, glass bar: %s (H55)", async (glass) => {
  mockGlass = glass;
  const onSelect = jest.fn();
  await renderBar(
    <HeaderActions
      right={[
        {
          filter: {
            accessibilityLabel: "Filter",
            active: true,
            items: [
              { id: "all", label: "All", selected: false },
              { id: "meals", label: "Meals", selected: true },
            ],
            onSelect,
          },
        },
      ]}
    />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Filter, Meals" }));
  expect(onSelect).toHaveBeenCalledWith("meals");
  expect(screen.queryByRole("menuitem")).toBeNull();
});

it("leaves the navigator's back button alone when no left side is given", async () => {
  await renderMobile(
    <HeaderActions right={[{ icon: "plus", label: "Add", onPress: jest.fn() }]} />,
  );
  expect(mockSetOptions.mock.calls.at(-1)?.[0]).not.toHaveProperty("headerLeft");
});

it("clears a side whose last button goes away", async () => {
  await renderMobile(<HeaderActions right={[false]} />);
  expect(mockSetOptions.mock.calls.at(-1)?.[0]).toEqual({ headerRight: undefined });
});

it("gives a drawn button the view a hint or a card measures", async () => {
  const anchor = createRef<View>();
  await renderBar(
    <HeaderActions right={[{ icon: "list.number", label: "Queue", anchor, onPress: jest.fn() }]} />,
  );
  expect(anchor.current).not.toBeNull();
});
