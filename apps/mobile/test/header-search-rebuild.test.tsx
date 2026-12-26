import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { act, render } from "@testing-library/react-native";
import { useHeaderConfigProps } from "expo-router/build/react-navigation/native-stack/views/useHeaderConfigProps";
import { NavigationContainer, NavigationContext } from "expo-router/react-navigation";
import type * as React from "react";
import { Dimensions } from "react-native";

type SearchBarProps = Record<
  "onFocus" | "onBlur" | "onChangeText" | "onCancelButtonPress",
  (event: { nativeEvent: { text: string } }) => void
>;

const mockBuilt = jest.fn();
const mockCommands = { focus: jest.fn(), setText: jest.fn() };
let mockBar: SearchBarProps;
jest.mock("react-native-screens", () => ({
  ...jest.requireActual("react-native-screens"),
  ScreenStackHeaderSearchBarView: ({ children }: { children: React.ReactNode }) => children,
  SearchBar: ({ ref, ...props }: SearchBarProps & { ref: React.Ref<typeof mockCommands> }) => {
    const { useEffect, useImperativeHandle } = jest.requireActual<typeof React>("react");
    mockBar = props;
    useImperativeHandle(ref, () => mockCommands);
    useEffect(() => mockBuilt(), []);
    return null;
  },
}));

const onChangeText = jest.fn();
let initialText = "";

function Header() {
  const props = useHeaderConfigProps({
    headerSearchBarOptions: { onChangeText, getInitialText: () => initialText },
    headerShown: true,
    route: { key: "schedule", name: "schedule" },
  } as unknown as Parameters<typeof useHeaderConfigProps>[0]);
  return props.children;
}

const header = (
  <NavigationContainer>
    <Header />
  </NavigationContainer>
);
const appear: (() => void)[] = [];
const navigation = {
  addListener: (event: string, listener: () => void) => {
    if (event === "transitionEnd") appear.push(listener);
    return () => appear.splice(appear.indexOf(listener), 1);
  },
};
const headerInStack = (
  <NavigationContext.Provider
    value={navigation as unknown as React.ContextType<typeof NavigationContext>}
  >
    {header}
  </NavigationContext.Provider>
);
const text = (value: string) => ({ nativeEvent: { text: value } });

const setTextSize = (fontScale: number) =>
  act(async () => Dimensions.set({ window: { ...Dimensions.get("window"), fontScale } }));

beforeEach(async () => {
  await setTextSize(1);
  mockBuilt.mockClear();
  onChangeText.mockClear();
  mockCommands.focus.mockClear();
  mockCommands.setText.mockClear();
  appear.length = 0;
  initialText = "";
});

it("rebuilds the header's search when the text size changes (#1989)", async () => {
  await render(header);
  expect(mockBuilt).toHaveBeenCalledTimes(1);
  await setTextSize(3);
  expect(mockBuilt).toHaveBeenCalledTimes(2);
});

it("waits until nobody is searching, so no typed text is lost (#1989)", async () => {
  await render(header);
  await act(async () => mockBar.onFocus(text("")));
  await act(async () => mockBar.onChangeText(text("taller")));
  await act(async () => mockBar.onBlur(text("taller")));
  expect(onChangeText).toHaveBeenCalledTimes(1);
  await setTextSize(3);
  expect(mockBuilt).toHaveBeenCalledTimes(1);
  await act(async () => mockBar.onCancelButtonPress(text("")));
  expect(mockBuilt).toHaveBeenCalledTimes(2);
});

it("leaves a header's search closed when nobody was searching (#1908)", async () => {
  await render(headerInStack);
  await act(async () => appear[0]?.());
  expect(mockCommands.focus).not.toHaveBeenCalled();
});

it("opens with the text of the search it takes over (#1908)", async () => {
  initialText = "taller";
  await render(headerInStack);
  expect(mockCommands.setText).toHaveBeenLastCalledWith("taller");
  await act(async () => mockBar.onFocus(text("taller")));
  await act(async () => appear[0]?.());
  expect(mockCommands.focus).toHaveBeenCalledTimes(1);
});

it("opens it once its stack has appeared when it was not on screen yet (#1908)", async () => {
  initialText = "taller";
  await render(headerInStack);
  await act(async () => appear[0]?.());
  expect(mockCommands.focus).toHaveBeenCalledTimes(2);
  expect(mockCommands.setText).toHaveBeenLastCalledWith("taller");
  expect(appear).toHaveLength(0);
});

it("keeps the native search able to open from its button and to report being closed (#1908)", () => {
  const source = readFileSync(
    join(dirname(require.resolve("react-native-screens/package.json")), "ios/RNSSearchBar.mm"),
    "utf8",
  );
  expect(source).toContain("_controller.delegate = self;");
  expect(source).toMatch(
    /- \(void\)focus\n\{[^}]*becomeFirstResponder[^}]*_controller\.active = YES;/,
  );
  expect(source).toMatch(
    /- \(void\)didDismissSearchController:[^{]*\{[^}]*emitOnChangeTextEventWithText:@""/,
  );
});
