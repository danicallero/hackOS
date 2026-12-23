import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PeoplePage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const address = vi.hoisted(() => ({ view: "certificates" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams({ view: address.view }),
  usePathname: () => "/users",
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({
  useCan: () => true,
  useSessionContext: () => ({ canAny: () => true }),
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({ data: undefined, loading: false, connected: true, refetch: vi.fn() }),
}));
vi.mock("@/lib/logistics", () => ({ logisticsApi: {} }));
vi.mock("@/components/common/object-views-nav", () => ({ ObjectViewsNav: () => null }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({ secondaryActions }: { secondaryActions?: React.ReactNode }) => (
    <header>{secondaryActions}</header>
  ),
}));
vi.mock("@/components/exports/presence-export-panel", () => ({
  PresenceExportPanel: () => <button type="button">export</button>,
}));
vi.mock("./views/certificates-tab", () => ({ AttendanceCertificatesTab: () => null }));
vi.mock("./views/hours-tab", () => ({ HoursTab: () => null }));
vi.mock("./views/overview-tab", () => ({ OverviewTab: () => null }));
vi.mock("./views/people-tab", () => ({ PeopleTab: () => null }));

describe("People view headers (H24, H54)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const certificateMenu = () => container.querySelector('header button[aria-label="moreActions"]');
  const exports = () =>
    [...container.querySelectorAll("header button")].filter(
      (button) => button.textContent === "export",
    );

  it("puts the certificate menu on Certificates and no export", async () => {
    address.view = "certificates";
    await act(async () => root.render(<PeoplePage />));
    expect(certificateMenu()).not.toBeNull();
    expect(exports()).toHaveLength(0);
  });

  it("puts the presence export on Presence and no certificate menu", async () => {
    address.view = "presence";
    await act(async () => root.render(<PeoplePage />));
    expect(certificateMenu()).toBeNull();
    expect(exports()).toHaveLength(1);
  });
});
