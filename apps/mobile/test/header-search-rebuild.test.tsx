import { act, render } from "@testing-library/react-native";
import { useHeaderConfigProps } from "expo-router/build/react-navigation/native-stack/views/useHeaderConfigProps";
import { NavigationContainer } from "expo-router/react-navigation";
import type * as React from "react";
import { Dimensions } from "react-native";

type SearchBarProps = Record<
  "onFocus" | "onBlur" | "onChangeText" | "onCancelButtonPress",
  (event: { nativeEvent: { text: string } }) => void
>;

const mockBuilt = jest.fn();
let mockBar: SearchBarProps;
jest.mock("react-native-screens", () => ({
  ...jest.requireActual("react-native-screens"),
  ScreenStackHeaderSearchBarView: ({ children }: { children: React.ReactNode }) => children,
  SearchBar: (props: SearchBarProps) => {
    mockBar = props;
    jest.requireActual<typeof React>("react").useEffect(() => mockBuilt(), []);
    return null;
  },
}));

const onChangeText = jest.fn();

function Header() {
  const props = useHeaderConfigProps({
    headerSearchBarOptions: { onChangeText },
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
const text = (value: string) => ({ nativeEvent: { text: value } });

const setTextSize = (fontScale: number) =>
  act(async () => Dimensions.set({ window: { ...Dimensions.get("window"), fontScale } }));

beforeEach(async () => {
  await setTextSize(1);
  mockBuilt.mockClear();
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
