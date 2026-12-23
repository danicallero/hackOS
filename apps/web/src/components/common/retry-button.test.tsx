import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StaleDataNotice } from "./stale-data-notice";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("shows the retry in progress until its promise settles, and starts it once", async () => {
  let settle = () => {};
  const onRetry = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(<StaleDataNotice error={null} onRetry={onRetry} />));
  const button = () =>
    [...document.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("retry"),
    ) as HTMLButtonElement;

  await act(async () => button().click());
  expect(button().getAttribute("aria-busy") ?? String(button().disabled)).toBe("true");
  await act(async () => button().click());
  expect(onRetry).toHaveBeenCalledTimes(1);

  await act(async () => settle());
  await act(async () => button().click());
  expect(onRetry).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
  container.remove();
});
