import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SponsorLogo } from "./sponsor-logo";

vi.mock("@/lib/company", () => ({ useLogoBleed: () => false }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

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

describe("SponsorLogo (H44)", () => {
  it("shows the fallback instead of a broken image when the logo fails", async () => {
    const onError = vi.fn();
    await act(async () =>
      root.render(
        <SponsorLogo
          logoUrl="https://cdn.test/gone.png"
          alt="Nimbus"
          fallback={<span>NC</span>}
          onError={onError}
        />,
      ),
    );
    expect(container.querySelectorAll("img")).toHaveLength(2);
    await act(async () => {
      container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("NC");
    expect(onError).toHaveBeenCalledOnce();
  });

  it("keeps the image when no fallback is given, for callers that handle failure themselves", async () => {
    await act(async () =>
      root.render(<SponsorLogo logoUrl="https://cdn.test/gone.png" alt="Nimbus" />),
    );
    await act(async () => {
      container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(container.querySelectorAll("img")).toHaveLength(2);
  });
});
