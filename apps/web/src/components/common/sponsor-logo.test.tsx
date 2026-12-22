import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { SponsorLogo } from "./sponsor-logo";

vi.mock("@/lib/company", () => ({ useLogoBleed: () => false }));

const dom = setupReactRoot();

describe("SponsorLogo (H44)", () => {
  it("shows the fallback instead of a broken image when the logo fails", async () => {
    const onError = vi.fn();
    await act(async () =>
      dom.root.render(
        <SponsorLogo
          logoUrl="https://cdn.test/gone.png"
          alt="Nimbus"
          fallback={<span>NC</span>}
          onError={onError}
        />,
      ),
    );
    expect(dom.container.querySelectorAll("img")).toHaveLength(2);
    await act(async () => {
      dom.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(dom.container.querySelector("img")).toBeNull();
    expect(dom.container.textContent).toBe("NC");
    expect(onError).toHaveBeenCalledOnce();
  });

  it("keeps the image when no fallback is given, for callers that handle failure themselves", async () => {
    await act(async () =>
      dom.root.render(<SponsorLogo logoUrl="https://cdn.test/gone.png" alt="Nimbus" />),
    );
    await act(async () => {
      dom.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(dom.container.querySelectorAll("img")).toHaveLength(2);
  });
});
