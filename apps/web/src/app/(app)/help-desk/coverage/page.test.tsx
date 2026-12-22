import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import CoveragePage from "./page";

const resource: {
  error: unknown;
  data: undefined;
  loading: boolean;
  stale: boolean;
  refetch: () => void;
} = {
  error: null,
  data: undefined,
  loading: false,
  stale: false,
  refetch: vi.fn(),
};

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/session", () => ({ useCan: () => true }));
vi.mock("@/lib/event-time", () => ({
  useEventTimeZone: () => "UTC",
  useEventZoneHint: () => null,
}));
vi.mock("@/app/(app)/help-desk/section-header", () => ({ HelpDeskSectionHeader: () => null }));
vi.mock("@/components/help-desk/schedule-view", () => ({ useDayLabel: () => () => "" }));
vi.mock("@/components/help-desk/shared", () => ({
  useHelpdesk: () => resource,
  HelpdeskError: ({ retry }: { retry?: () => void }) => (
    <p data-retry={retry ? "yes" : "no"}>load error</p>
  ),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resource.error = null;
});

describe("coverage range errors (H67, R038)", () => {
  it("shows a translated cause for a rejected range, never the backend text, and no Retry", async () => {
    resource.error = new ApiError(
      400,
      "BAD_REQUEST",
      "At most 500 slots; use a larger step or a shorter range",
    );
    await act(async () => root.render(<CoveragePage />));
    expect(container.textContent).toContain("helpDeskCoverageTooManySlots");
    expect(container.textContent).not.toContain("At most 500 slots");
    expect(container.querySelector("button")).toBeNull();
  });
});
