import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PageHeader } from "@/components/common/page-header";
import { PublicContentShell } from "./public-content-shell";

const path = vi.hoisted(() => ({ current: "/timetable" }));

vi.mock("next/navigation", () => ({
  usePathname: () => path.current,
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ status: "unauthenticated" }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/layout/public-top-bar", () => ({ PublicTopBar: () => null }));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: () => null }));

describe("public records without a sidebar (H45, H55)", () => {
  it.each([
    ["/timetable", "/"],
    ["/gallery", "/"],
    ["/gallery/4", "/gallery"],
  ])("gives %s a way back to %s", (pathname, parent) => {
    path.current = pathname;
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() =>
      root.render(
        <PublicContentShell>
          <PageHeader title="Schedule" />
        </PublicContentShell>,
      ),
    );
    expect(getByRole(container, "link", { name: "backToParent" }).getAttribute("href")).toBe(
      parent,
    );
    expect(queryByRole(container, "heading", { name: "Schedule" })).not.toBeNull();
    act(() => root.unmount());
  });
});
