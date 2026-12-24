import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { FieldLibraryPicker } from "@/components/field-library-picker";
import { PressableFeedback } from "@/components/pressable-feedback";
import { colors, pressed } from "@/theme";
import { renderMobile } from "./render";

const mockHaptic = jest.fn();
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptic: (intent: string) => mockHaptic(intent) }));

const style = () => StyleSheet.flatten(screen.getByRole("button").props.style);

describe("PressableFeedback (H55)", () => {
  it("rounds the row highlight like the control it belongs to", async () => {
    await renderMobile(
      <PressableFeedback
        accessibilityRole="button"
        feedback="row"
        focusRadius={0}
        testOnly_pressed
        onPress={() => {}}
      >
        <Text>Row</Text>
      </PressableFeedback>,
    );
    expect(style()).toMatchObject({ backgroundColor: colors.hover, borderRadius: 0 });
  });

  it("fades a control that cannot be used, not one that is working", async () => {
    const { rerender } = await renderMobile(
      <PressableFeedback accessibilityRole="button" feedback="none" disabled />,
    );
    expect(style().opacity).toBe(pressed.disabledOpacity);
    await rerender(
      <PressableFeedback
        accessibilityRole="button"
        accessibilityState={{ busy: true }}
        feedback="none"
        disabled
      />,
    );
    expect(style()?.opacity).toBeUndefined();
  });

  it("gives its haptic on press", async () => {
    await renderMobile(
      <PressableFeedback accessibilityRole="button" haptic="light" onPress={() => {}} />,
    );
    await fireEvent.press(screen.getByRole("button"));
    expect(mockHaptic).toHaveBeenCalledWith("light");
  });

  it("shows a value that cannot be changed as text, not as a faded button", async () => {
    await renderMobile(<FieldLibraryPicker disabled value={["Galego"]} onChange={() => {}} />);
    expect(screen.getByText("Galego")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
