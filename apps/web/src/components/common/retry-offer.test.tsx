import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

import { ApiError } from "@/lib/api";
import { apiErrorText, retryAction } from "@/lib/api-error-text";
import { ContextualError } from "./contextual-error";
import { LoadFailure } from "./load-failure";

const t = ((key: string) => key) as Parameters<typeof apiErrorText>[1];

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
});

const refused = new ApiError(403, "forbidden", "English server copy");
const transient: [string, unknown][] = [
  ["500", new ApiError(500, "internal", "")],
  ["503", new ApiError(503, "unavailable", "")],
  ["429", new ApiError(429, "rate_limited", "")],
  ["network", new TypeError("Failed to fetch")],
  ["timeout", new RequestTimeoutError()],
];

const surfaces = {
  ContextualError: (error: unknown, onRetry: () => void) => (
    <ContextualError message={apiErrorText(error, t, "failed")} error={error} onRetry={onRetry} />
  ),
  LoadFailure: (error: unknown, onRetry: () => void) => (
    <LoadFailure title="failed" error={error} onRetry={onRetry} />
  ),
};

describe.each(Object.entries(surfaces))("%s Retry (R038)", (_name, surface) => {
  it("states the reason of a refusal and offers no Retry", () => {
    act(() => root.render(surface(refused, vi.fn())));
    expect(container.textContent).toContain(apiErrorText(refused, t, "failed"));
    expect(container.querySelector("button")).toBeNull();
  });

  it.each(transient)("offers Retry after a %s failure", (_kind, error) => {
    const onRetry = vi.fn();
    act(() => root.render(surface(error, onRetry)));
    act(() => container.querySelector("button")?.click());
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("rejects a localized string next to Retry at compile time", () => {
    // @ts-expect-error a string cannot say whether retrying helps
    act(() => root.render(<ContextualError message="x" error="reason" onRetry={() => {}} />));
    // @ts-expect-error Retry needs the caught error
    act(() => root.render(<LoadFailure title="x" onRetry={() => {}} />));
  });
});

it("adds Retry to an error toast only when it can help (R038)", () => {
  const onClick = vi.fn();
  expect(retryAction(refused, t, onClick)).toBeUndefined();
  expect(retryAction(new TypeError(), t, onClick)).toEqual({ label: "retry", onClick });
});
