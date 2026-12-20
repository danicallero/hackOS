import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import { StaleDataNotice } from "./stale-data-notice";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("StaleDataNotice", () => {
  it("floats out of flow and keeps Retry reachable", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const onRetry = vi.fn();
    act(() => root.render(<StaleDataNotice onRetry={onRetry} />));
    const status = container.querySelector('[role="status"]');
    expect(status?.className).toContain("fixed");
    act(() => container.querySelector("button")?.click());
    expect(onRetry).toHaveBeenCalledOnce();
    act(() => root.unmount());
    container.remove();
  });
});
