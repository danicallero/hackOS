import { screen, within } from "@testing-library/react-native";
import type * as React from "react";
import type { ReactNode } from "react";
import type { RevealController } from "@/components/reveal-overlay";

const mockMe: { visibleRoleName: string | null } = { visibleRoleName: "Mentor" };
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: mockMe }) }));
jest.mock("@/components/symbol", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    SymbolView: ({ name }: { name: string }) =>
      ReactLib.createElement(Native.View, { testID: `symbol-${name}` }),
  };
});
jest.mock("@/components/glass-view", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  return {
    isRealLiquidGlassAvailable: () => true,
    GlassView: ({ children, colorScheme }: { children: ReactNode; colorScheme: string }) =>
      ReactLib.createElement(Native.View, { testID: `glass-${colorScheme}` }, children),
  };
});
jest.mock("@/components/wallet-screen", () => ({
  __esModule: true,
  default: function MockWallet({ onStage }: { onStage: (dark: boolean) => void }) {
    const { useEffect } = jest.requireActual<typeof React>("react");
    useEffect(() => onStage(true), [onStage]);
    return null;
  },
}));
jest.mock("@/components/reveal-overlay", () => ({
  useReveal: jest.fn(),
  useToolbarRevealButton: () => false,
  RevealOverlay: ({
    accessory,
    children,
  }: {
    accessory: ReactNode;
    children: (inset: number) => ReactNode;
  }) => [children(0), accessory],
}));

import { WalletReveal } from "@/components/account-wallet";
import { iconForRole } from "@/lib/role-filters";
import { renderMobile } from "./render";

const wallet = {} as RevealController;

it.each([
  ["Mentor", "Mentor"],
  [null, "Unassigned"],
])("shows the role %s in a dark glass capsule with its symbol (H28, #1997)", async (role, word) => {
  mockMe.visibleRoleName = role;
  await renderMobile(<WalletReveal wallet={wallet} />);
  const capsule = within(screen.getByTestId("glass-dark"));
  expect(capsule.getByText(word)).toBeTruthy();
  expect(capsule.getByTestId(`symbol-${iconForRole(role)}`)).toBeTruthy();
});
