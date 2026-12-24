import { fireEvent, screen } from "@testing-library/react-native";
import { createRef, type ReactElement } from "react";
import { Text, type View } from "react-native";
import { renderMobile } from "./render";

type MockProps = Record<string, unknown> & { children?: unknown };

let mockGlass = false;
const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({ useNavigation: () => ({ setOptions: mockSetOptions }) }));
jest.mock("expo-router/stack", () => {
  const { Pressable, Text: MockText, View: MockView } = jest.requireActual("react-native");
  const Toolbar = Object.assign(
    ({ children, placement }: MockProps) => (
      <MockView testID={`toolbar-${placement}`}>{children}</MockView>
    ),
    {
      Badge: ({ children }: MockProps) => <MockText>{children}</MockText>,
      Button: ({ children, icon: _icon, ...props }: MockProps) => (
        <Pressable accessibilityRole="button" {...props}>
          {children}
        </Pressable>
      ),
      Label: ({ children }: MockProps) => <MockText>{children}</MockText>,
      Menu: ({ children, accessibilityLabel }: MockProps) => (
        <MockView accessibilityLabel={accessibilityLabel}>{children}</MockView>
      ),
      MenuAction: ({ children, onPress }: MockProps) => (
        <Pressable accessibilityRole="menuitem" onPress={onPress}>
          <MockText>{children}</MockText>
        </Pressable>
      ),
      Spacer: () => null,
      View: ({ children }: MockProps) => children,
    },
  );
  return { __esModule: true, default: { Toolbar } };
});
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children?: unknown }) => children ?? null,
  isRealLiquidGlassAvailable: () => mockGlass,
}));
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
