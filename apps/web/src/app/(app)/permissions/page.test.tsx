import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import PermissionsPage from "./page";

vi.mock("@/lib/session", () => ({ useCan: () => false }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/common/access-denied", () => ({
  AccessDenied: ({ ask }: { ask: string }) => <div data-testid="access-denied">{ask}</div>,
}));

const dom = setupReactRoot();

describe("PermissionsPage capability guard", () => {
  it("shows the denied state before mounting the permissions editor", async () => {
    await act(async () => dom.root.render(<PermissionsPage />));

    expect(dom.container.querySelector("[data-testid=access-denied]")?.textContent).toBe(
      "noPermissionsAccessDesc",
    );
    expect(dom.container.querySelector("form")).toBeNull();
  });
});
