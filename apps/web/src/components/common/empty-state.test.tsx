import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { EmptyState } from "./empty-state";
import { LoadFailure } from "./load-failure";
import { PageSection } from "./page-section";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLElement;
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

const render = (node: React.ReactNode) => act(() => root.render(node));
const classes = () => container.querySelector('[data-slot="empty-state"]')?.className ?? "";

describe("EmptyState (H55)", () => {
  it("keeps the same drawing when the page around it renders again", () => {
    render(<EmptyState art="contacts" title="Nobody yet" />);
    const line = container.querySelector("svg g path");
    expect(line).not.toBeNull();
    render(<EmptyState art="contacts" title="Still nobody" />);
    expect(container.contains(line)).toBe(true);
  });

  it.each([undefined, true])("centres its content with inline=%s", (inline) => {
    render(<EmptyState inline={inline} art="clock" title="Nothing" />);
    expect(classes()).toContain("items-center");
    expect(classes()).toContain("text-center");
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("drops the page height inside a titled section", () => {
    render(<EmptyState art="scan" title="Nothing" />);
    expect(classes()).toContain("min-h-");
    render(
      <PageSection title="Passes">
        <EmptyState art="scan" title="Nothing" />
      </PageSection>,
    );
    expect(classes()).not.toBe("");
    expect(classes()).not.toContain("min-h-");
  });
});

describe("LoadFailure (H55)", () => {
  it("shows the reason without Retry when retrying cannot help", () => {
    render(
      <LoadFailure title="failed" error={new ApiError(403, "FORBIDDEN", "no")} onRetry={vi.fn()} />,
    );
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("failed");
    expect(alert?.textContent).not.toBe("failed");
    expect(container.querySelector("button")).toBeNull();
  });

  it("offers Retry for a transient failure", () => {
    const retry = vi.fn();
    render(<LoadFailure title="failed" error={new ApiError(503, "DOWN", "no")} onRetry={retry} />);
    act(() => container.querySelector("button")?.click());
    expect(retry).toHaveBeenCalledOnce();
  });
});
