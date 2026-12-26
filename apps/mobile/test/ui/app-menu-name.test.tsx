const mockMenuProps = jest.fn();
jest.mock("@expo/ui/swift-ui", () => {
  const pass = ({ children }: { children?: unknown }) => children ?? null;
  return {
    Button: pass,
    Host: pass,
    Image: pass,
    Label: pass,
    Menu: (props: { label: unknown }) => {
      mockMenuProps(props);
      return props.label;
    },
    RNHostView: pass,
    Section: pass,
    Toggle: pass,
  };
});
jest.mock("@expo/ui/swift-ui/modifiers", () => ({
  accessibilityLabel: (label: string) => ({ label }),
  disabled: () => ({}),
}));

import { Text } from "react-native";
import { MenuView } from "@/components/app-menu";
import { renderMobile } from "./render";

it("names the button SwiftUI draws around a menu's trigger (H55, #1974)", async () => {
  await renderMobile(
    <MenuView accessibilityLabel="Badge options" actions={[{ id: "qr", title: "Scan QR code" }]}>
      <Text>trigger</Text>
    </MenuView>,
  );
  expect(mockMenuProps).toHaveBeenCalledWith(
    expect.objectContaining({ modifiers: [{ label: "Badge options" }] }),
  );
});
