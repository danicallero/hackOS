import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Alert, Dimensions, Pressable, Text, TextInput, View } from "react-native";

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockParams = { id: "" };
let mockCrease: { x: number; width: number } | null = null;
let mockSideInsets = { left: 0, right: 0 };
const mockUseBookCrease = jest.fn(() => mockCrease);
const mockRouter = {
  back: mockBack,
  canGoBack: () => true,
  push: mockPush,
  replace: jest.fn(),
};

jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ addListener: () => () => {} }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

const mockPreventRemove = jest.fn();
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (...args: unknown[]) => mockPreventRemove(...args),
}));

jest.mock("@/lib/vertical-bar-edge", () => ({
  SideInsetsAppliedContext: require("react").createContext(false),
  SurfaceInsetsContext: require("react").createContext(null),
  useSideInsets: () => mockSideInsets,
}));

jest.mock("@/theme/fold-region", () => ({
  bookPageInsets: (width: number, crease: typeof mockCrease, side: typeof mockSideInsets) =>
    crease ? { left: 0, right: width - crease.x } : side,
  useBookCrease: () => mockUseBookCrease(),
}));

import {
  NativeFormSheet,
  NativeFormSheetScreen,
  useSheetDismiss,
} from "@/components/native-form-sheet";

function Opener() {
  const [open, setOpen] = useState(true);
  return open ? (
    <NativeFormSheet
      content={
        <Pressable accessibilityLabel="close" onPress={() => setOpen(false)}>
          <Text>x</Text>
        </Pressable>
      }
      onClose={() => setOpen(false)}
      route="/form-screen"
    />
  ) : null;
}

function StatefulContent() {
  const [value, setValue] = useState("");
  return <TextInput accessibilityLabel="draft" onChangeText={setValue} value={value} />;
}

function FrameProbe({
  children,
  frameInsets,
}: {
  children: React.ReactNode;
  frameInsets: { left: number; right: number };
}) {
  return (
    <View
      testID="frame-probe"
      style={{ marginLeft: frameInsets.left, marginRight: frameInsets.right }}
    >
      {children}
    </View>
  );
}

describe("creator route dismissal", () => {
  it("pushes the creator as a full-screen route and goes back once when its close control is pressed", async () => {
    await render(<Opener />);
    const [target] = mockPush.mock.calls[0] as [{ pathname: string; params: { id: string } }];
    expect(target.pathname).toBe("/form-screen");
    mockParams.id = target.params.id;
    await render(<NativeFormSheetScreen />);
    expect(mockBack).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("close"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe("a route taken away without `beforeRemove`, as a link does (H55)", () => {
  it.each([false, true])("tells the opener once that it closed, with dirty=%s", async (dirty) => {
    mockPush.mockClear();
    const onClose = jest.fn();
    await render(<NativeFormSheet content={null} dirty={dirty} onClose={onClose} />);
    const [target] = mockPush.mock.calls[0] as [{ params: { id: string } }];
    mockParams.id = target.params.id;
    const route = await render(<NativeFormSheetScreen />);
    expect(onClose).not.toHaveBeenCalled();
    await route.unmount();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says nothing to an opener that is gone", async () => {
    mockPush.mockClear();
    const onClose = jest.fn();
    const opener = await render(<NativeFormSheet content={null} onClose={onClose} />);
    const [target] = mockPush.mock.calls[0] as [{ params: { id: string } }];
    mockParams.id = target.params.id;
    const route = await render(<NativeFormSheetScreen />);
    await opener.unmount();
    await route.unmount();
    expect(onClose).not.toHaveBeenCalled();
  });
});

function DismissControl() {
  const dismiss = useSheetDismiss();
  return (
    <Pressable accessibilityLabel="dismiss" onPress={dismiss}>
      <Text>x</Text>
    </Pressable>
  );
}

describe("a control drawn inside the route", () => {
  it("pops the route itself, without waiting for the opener to re-render", async () => {
    mockBack.mockClear();
    mockPush.mockClear();
    await render(<NativeFormSheet content={<DismissControl />} onClose={() => {}} />);
    const [target] = mockPush.mock.calls[0] as [{ params: { id: string } }];
    mockParams.id = target.params.id;
    await render(<NativeFormSheetScreen />);
    await fireEvent.press(screen.getByLabelText("dismiss"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe("native form sheet store and frame", () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockPush.mockClear();
    mockParams.id = "";
    mockCrease = null;
    mockSideInsets = { left: 0, right: 0 };
  });

  it("notifies only the route whose content changed when a form opens a nested sheet", async () => {
    let updateSecond = () => {};
    function StatefulOpener({ name }: { name: string }) {
      const [version, setVersion] = useState(0);
      if (name === "second") updateSecond = () => setVersion((current) => current + 1);
      return (
        <>
          <Pressable accessibilityLabel={`update-${name}`} onPress={() => setVersion(version + 1)}>
            <Text>Update</Text>
          </Pressable>
          <NativeFormSheet
            content={<Text>{`${name}-${version}`}</Text>}
            onClose={() => {}}
            route="/form-screen"
          />
        </>
      );
    }
    let firstFrames = 0;
    let secondFrames = 0;
    function FirstFrame(props: React.ComponentProps<typeof FrameProbe>) {
      firstFrames += 1;
      return <FrameProbe {...props} />;
    }
    function SecondFrame(props: React.ComponentProps<typeof FrameProbe>) {
      secondFrames += 1;
      return <FrameProbe {...props} />;
    }

    await render(
      <>
        <StatefulOpener name="first" />
        <StatefulOpener name="second" />
      </>,
    );
    const firstId = (mockPush.mock.calls[0]?.[0] as { params: { id: string } }).params.id;
    const secondId = (mockPush.mock.calls[1]?.[0] as { params: { id: string } }).params.id;
    mockParams.id = firstId;
    await render(<NativeFormSheetScreen frame={FirstFrame} />);
    mockParams.id = secondId;
    await render(<NativeFormSheetScreen frame={SecondFrame} />);
    const firstBefore = firstFrames;
    const secondBefore = secondFrames;

    await act(async () => updateSecond());

    expect(firstFrames).toBe(firstBefore);
    expect(secondFrames).toBeGreaterThan(secondBefore);
  });

  it("keeps a full-screen editor on one book page and preserves its draft on resize", async () => {
    const metrics = { width: 952, height: 669, scale: 1, fontScale: 1 };
    Dimensions.set({ window: metrics, screen: metrics });
    mockSideInsets = { left: 0, right: 64 };
    await render(
      <NativeFormSheet content={<StatefulContent />} onClose={() => {}} route="/form-screen" />,
    );
    const [target] = mockPush.mock.calls[0] as [{ params: { id: string } }];
    mockParams.id = target.params.id;
    let updateRoute = () => {};
    function RoutedScreen() {
      const [, setVersion] = useState(0);
      updateRoute = () => setVersion((current) => current + 1);
      return <NativeFormSheetScreen frame={FrameProbe} />;
    }
    const route = await render(<RoutedScreen />);
    await fireEvent.changeText(screen.getByLabelText("draft"), "preserved draft");
    expect(route.getByTestId("frame-probe").props.style).toEqual({ marginLeft: 0, marginRight: 0 });

    const bookMetrics = { width: 960, height: 669, scale: 1, fontScale: 1 };
    await act(async () => {
      mockCrease = { x: 470, width: 12 };
      mockUseBookCrease.mockReturnValue(mockCrease);
      Dimensions.set({ window: bookMetrics, screen: bookMetrics });
      updateRoute();
    });

    expect(route.getByTestId("frame-probe").props.style).toEqual({
      marginLeft: 0,
      marginRight: 490,
    });
    expect(screen.getByLabelText("draft").props.value).toBe("preserved draft");

    await act(async () => {
      mockCrease = null;
      mockUseBookCrease.mockReturnValue(mockCrease);
      const unfoldedMetrics = { width: 900, height: 669, scale: 1, fontScale: 1 };
      Dimensions.set({ window: unfoldedMetrics, screen: unfoldedMetrics });
      updateRoute();
    });
    expect(route.getByTestId("frame-probe").props.style).toEqual({ marginLeft: 0, marginRight: 0 });
    expect(screen.getByLabelText("draft").props.value).toBe("preserved draft");
  });
});

describe("a sheet holding input (#1997)", () => {
  it("asks before it is dismissed, and closes only once that is confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onClose = jest.fn();
    mockBack.mockClear();
    mockPush.mockClear();
    function Draft() {
      const dismiss = useSheetDismiss();
      return <Pressable accessibilityLabel="leave" onPress={dismiss} />;
    }
    await render(<NativeFormSheet content={<Draft />} dirty onClose={onClose} />);
    const [target] = mockPush.mock.calls[0] as [{ params: { id: string } }];
    mockParams.id = target.params.id;
    await render(<NativeFormSheetScreen />);
    expect(mockPreventRemove).toHaveBeenLastCalledWith(true, expect.any(Function));
    await fireEvent.press(screen.getByLabelText("leave"));
    expect(onClose).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
    const discard = alert.mock.calls[0]?.[2]?.find((button) => button.style === "destructive");
    await act(async () => discard?.onPress?.());
    expect(onClose).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});
