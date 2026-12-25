import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import { ApiError } from "@/lib/api";
import { StaleDataNotice } from "./stale-data-notice";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("StaleDataNotice", () => {
  it("floats out of flow and offers Retry only when it can help (R038)", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const onRetry = vi.fn();
    act(() => root.render(<StaleDataNotice error={new Error()} onRetry={onRetry} />));
    const status = container.querySelector('[role="status"]');
    expect(status?.className).toContain("fixed");
    act(() => container.querySelector("button")?.click());
    expect(onRetry).toHaveBeenCalledOnce();
    act(() =>
      root.render(<StaleDataNotice error={new ApiError(403, "forbidden", "")} onRetry={onRetry} />),
    );
    expect(container.textContent).toBe("staleDataNotice");
    expect(container.querySelector("button")).toBeNull();
    act(() => root.unmount());
    container.remove();
  });
});
