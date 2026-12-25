import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { BACKDROP_INK, InkContext, PAGE_INK, useInk } from "@/components/form-ink";
import { ModalSheet } from "@/components/sheet-scaffold";
import { paintedSpan } from "./painted-span";

jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@/theme/fold-region", () => ({
  ...jest.requireActual("@/theme/fold-region"),
  useVerticalBarEdge: () => "right",
}));
jest.mock("@/components/keyboard-scroll-view", () => {
  const { View } = jest.requireActual("react-native");
  return {
    KeyboardScrollView: ({ children }: { children: React.ReactNode }) => (
      <View testID="scroll">{children}</View>
    ),
  };
});
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => ({ cancel: "Cancel", close: "Close" })[key] ?? key }),
}));

function InkProbe() {
  const ink = useInk();
  return <Text testID="ink">{ink.scheme ?? "page"}</Text>;
}

it("keeps the title and its buttons out of what scrolls (H55)", async () => {
  const save = jest.fn();
  await render(
    <ModalSheet
      title="Add record"
      closes="cancel"
      onClose={jest.fn()}
      action={{ icon: "checkmark", label: "Save", onPress: save }}
    >
      <Text>Body</Text>
    </ModalSheet>,
  );
  const scroll = within(screen.getByTestId("scroll"));
  expect(scroll.getByText("Body")).toBeTruthy();
  expect(scroll.queryByText("Add record")).toBeNull();
  expect(screen.getByRole("header", { name: "Add record" })).toBeTruthy();
  expect(screen.getByLabelText("Cancel")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Save"));
  expect(save).toHaveBeenCalledTimes(1);
});

it("does not save twice while it is saving (H55)", async () => {
  await render(
    <ModalSheet
      title="Add record"
      onClose={jest.fn()}
      action={{ icon: "checkmark", label: "Save", busy: true, onPress: jest.fn() }}
    >
      <Text>Body</Text>
    </ModalSheet>,
  );
  expect(screen.getByLabelText("Save")).toBeDisabled();
});

it("leaves one way out when choices apply as they are made (H55)", async () => {
  const close = jest.fn();
  await render(
    <ModalSheet title="Topics" done onClose={close}>
      <Text>Body</Text>
    </ModalSheet>,
  );
  await fireEvent.press(screen.getByLabelText("Close"));
  expect(close).toHaveBeenCalledTimes(1);
});

it("is neutral over a colour page unless that page tints its sheets (H55)", async () => {
  const sheet = (
    <ModalSheet title="Topics" onClose={jest.fn()}>
      <InkProbe />
    </ModalSheet>
  );
  const view = await render(
    <InkContext.Provider value={BACKDROP_INK}>{sheet}</InkContext.Provider>,
  );
  expect(screen.getByTestId("ink")).toHaveTextContent("page");
  expect(StyleSheet.flatten(screen.getByRole("header").props.style).color).toEqual(PAGE_INK.label);
  await view.rerender(
    <InkContext.Provider value={{ ...BACKDROP_INK, sheetTint: "rgb(20, 30, 60)" }}>
      {sheet}
    </InkContext.Provider>,
  );
  expect(screen.getByTestId("ink")).toHaveTextContent("dark");
});

it("keeps the action off the title beside the Duo's side column (H55, #1917)", async () => {
  await render(
    <ModalSheet
      title="Engadir evento"
      onClose={jest.fn()}
      action={{ icon: "checkmark", label: "Save", onPress: jest.fn() }}
    >
      <Text>Body</Text>
    </ModalSheet>,
  );
  const title = paintedSpan("sheet-title", 466);
  const buttons = paintedSpan("sheet-buttons", 466);
  expect(title.left - buttons.left).toBeGreaterThanOrEqual(44);
  expect(buttons.right - title.right).toBeGreaterThanOrEqual(44);
});
