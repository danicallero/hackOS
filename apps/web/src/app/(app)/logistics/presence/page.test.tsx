import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PresencePage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const view = vi.hoisted(() => ({ tab: "certificates" }));

vi.mock("@/lib/url-tab", () => ({
  useUrlTab: () => ({ tab: view.tab, setTab: vi.fn() }),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({ data: undefined, loading: false, connected: true, refetch: vi.fn() }),
}));
vi.mock("@/lib/logistics", () => ({ logisticsApi: {} }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({ secondaryActions }: { secondaryActions?: React.ReactNode }) => (
    <header>{secondaryActions}</header>
  ),
}));
vi.mock("@/components/exports/presence-export-panel", () => ({
  PresenceExportPanel: () => <button type="button">export</button>,
}));
vi.mock("./certificates-tab", () => ({ AttendanceCertificatesTab: () => null }));
vi.mock("./hours-tab", () => ({ HoursTab: () => null }));
vi.mock("./people-tab", () => ({ PeopleTab: () => null }));

describe("PresencePage exports (H54)", () => {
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

  it.each([
    ["certificates", 0],
    ["hours", 1],
  ])("shows %s with %i header export buttons", async (tab, count) => {
    view.tab = tab;
    await act(async () => root.render(<PresencePage />));
    const exports = [...container.querySelectorAll("header button")].filter(
      (button) => button.textContent === "export",
    );
    expect(exports).toHaveLength(count);
  });

  it("puts the certificate settings gear on the certificates view only (H24)", async () => {
    view.tab = "certificates";
    await act(async () => root.render(<PresencePage />));
    expect(
      container.querySelector('header button[aria-label="certificateSettingsTitle"]'),
    ).not.toBeNull();
    view.tab = "hours";
    await act(async () => root.render(<PresencePage />));
    expect(
      container.querySelector('header button[aria-label="certificateSettingsTitle"]'),
    ).toBeNull();
  });
});
