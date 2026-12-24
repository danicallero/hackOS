import { act, render, screen } from "@testing-library/react-native";
import { Keyboard, Platform, StyleSheet, Text, View } from "react-native";
import { SheetModal } from "@/components/app-sheet";
import { DateTimeField } from "@/components/date-time-field";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { InkTextInput } from "@/components/ink-text-input";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { colors } from "@/theme";
import { renderMobile } from "./render";

jest.mock("@react-native-community/datetimepicker", () => ({
  __esModule: true,
  default: (props: object) => {
    const { View: MockView } = jest.requireActual("react-native");
    return <MockView testID="picker" {...props} />;
  },
}));

const fields = (
  <>
    <InkTextInput accessibilityLabel="name" />
    <DateTimeField
      dateAccessibilityLabel="date"
      onChange={jest.fn()}
      timeAccessibilityLabel="time"
      value={new Date("2027-02-26T10:00:00Z")}
    />
  </>
);

afterEach(() => jest.restoreAllMocks());

it("opens a dark keyboard and a dark date picker on a wash (H55)", async () => {
  await render(<InkContext.Provider value={BACKDROP_INK}>{fields}</InkContext.Provider>);
  expect(screen.getByLabelText("name").props.keyboardAppearance).toBe("dark");
  expect(screen.getByTestId("picker").props.themeVariant).toBe("dark");
});

it("leaves both to the system on a neutral page (H55)", async () => {
  await render(fields);
  expect(screen.getByLabelText("name").props.keyboardAppearance).toBeUndefined();
  expect(screen.getByTestId("picker").props.themeVariant).toBeUndefined();
});

it("gives a reused iOS field a cursor color that differs from the last one's (H55, #1935)", async () => {
  await render(
    <InkContext.Provider value={BACKDROP_INK}>
      <InkTextInput accessibilityLabel="line" />
      <InkTextInput accessibilityLabel="notes" multiline />
    </InkContext.Provider>,
  );
  const cursor = (label: string) => screen.getByLabelText(label).props.selectionColor;
  expect(cursor("line")).toBe(colors.onBackdrop);
  expect(cursor("notes")).toBe(colors.onBackdropMultilineCursor);
  expect(cursor("notes")).not.toBe(cursor("line"));
});

describe("on Android (H55)", () => {
  function keyboard() {
    const listeners: Record<string, (event: object) => void> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
      listeners[name] = listener as (event: object) => void;
      return { remove: jest.fn() } as never;
    });
    return listeners;
  }
  const covered = () =>
    StyleSheet.flatten(screen.getByText("form").parent?.parent?.parent?.props.style);

  async function openAt(bottom: number) {
    jest.replaceProperty(Platform, "OS", "android");
    const listeners = keyboard();
    jest
      .spyOn(View.prototype, "measureInWindow")
      .mockImplementation((done) => done(0, 100, 400, bottom - 100));
    await render(
      <View testID="frame">
        <KeyboardScrollView testID="scroll">
          <Text>form</Text>
        </KeyboardScrollView>
      </View>,
    );
    await act(() => listeners.keyboardDidShow?.({ endCoordinates: { screenY: 500 } }));
    return listeners;
  }

  it("gives up only what the keyboard covers, and takes it back", async () => {
    const listeners = await openAt(800);
    expect(covered().paddingBottom).toBe(300);
    await act(() => listeners.keyboardDidHide?.({}));
    expect(covered().paddingBottom).toBe(0);
  });

  it("does nothing when a sheet has already moved it above the keyboard", async () => {
    await openAt(480);
    expect(covered().paddingBottom).toBe(0);
  });

  it("makes room once inside a sheet, which already moves up by itself", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const listeners = keyboard();
    jest
      .spyOn(View.prototype, "measureInWindow")
      .mockImplementation((done) => done(0, 100, 400, 700));
    await renderMobile(
      <SheetModal visible onRequestClose={jest.fn()}>
        <KeyboardScrollView testID="form">
          <Text>form</Text>
        </KeyboardScrollView>
      </SheetModal>,
    );
    await act(() =>
      listeners.keyboardDidShow?.({ endCoordinates: { screenY: 500, height: 300 }, duration: 0 }),
    );
    const around = StyleSheet.flatten(screen.getByTestId("form").parent?.props.style);
    expect(around.paddingBottom).toBeUndefined();
  });

  it("keeps the focused field off the keyboard's edge", async () => {
    await openAt(800);
    expect(screen.getByTestId("scroll").props.fadingEdgeLength.end).toBeGreaterThan(0);
  });

  it.each([
    ["on a wash", BACKDROP_INK, BACKDROP_INK.fill, BACKDROP_INK.label],
    ["on a neutral page", PAGE_INK, colors.elevatedSurface, colors.label],
  ])("draws the date and time chips %s in its ink", async (_page, ink, background, label) => {
    jest.replaceProperty(Platform, "OS", "android");
    await render(<InkContext.Provider value={ink}>{fields}</InkContext.Provider>);
    for (const name of ["date", "time"]) {
      const chip = screen.getByLabelText(name);
      expect(chip).toHaveStyle({ backgroundColor: background });
    }
    expect(screen.getByText(/2\/26|26\/2/)).toHaveStyle({ color: label });
  });
});

it("states the line height of every iOS field, so a reused one drops the last (H55, #1977)", async () => {
  await render(
    <>
      <InkTextInput accessibilityLabel="search" style={{ fontSize: 17 }} />
      <InkTextInput accessibilityLabel="title" style={[{ fontSize: 28 }, { lineHeight: 34 }]} />
      <InkTextInput accessibilityLabel="bare" />
    </>,
  );
  const lineHeight = (label: string) =>
    StyleSheet.flatten(screen.getByLabelText(label).props.style).lineHeight;
  expect(lineHeight("search")).toBeCloseTo(20.3, 1);
  expect(lineHeight("title")).toBe(34);
  expect(lineHeight("bare")).toBeGreaterThan(0);
});
