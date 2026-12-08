import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockParams = { id: "" };

jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => ({
      back: mockBack,
      canGoBack: () => true,
      push: mockPush,
      replace: jest.fn(),
    }),
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ addListener: () => () => {} }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});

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
