import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROW_CLASS } from "./page-section";
import { PROPERTY_ROW } from "./property-list";
import { SkeletonProperties, SkeletonRegion, SkeletonRows, SkeletonSection } from "./skeletons";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
const render = (node: React.ReactNode) => act(() => root.render(node));

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("loading placeholders (H72, H55)", () => {
  it("announces loading once and hides every block from assistive technology", () => {
    render(
      <SkeletonRegion>
        <SkeletonSection>
          <SkeletonRows rows={2} meta />
        </SkeletonSection>
      </SkeletonRegion>,
    );
    const regions = container.querySelectorAll('[role="status"]');
    expect(regions).toHaveLength(1);
    expect(regions[0].getAttribute("aria-busy")).toBe("true");
    expect(container.querySelectorAll(".sr-only")).toHaveLength(1);
    for (const block of container.querySelectorAll('[data-slot="skeleton"]'))
      expect(block.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("fades in after the delay by default and can opt out", () => {
    render(<SkeletonRegion>x</SkeletonRegion>);
    expect(container.querySelector(".loading-delayed")).not.toBeNull();
    render(<SkeletonRegion delayed={false}>x</SkeletonRegion>);
    expect(container.querySelector(".loading-delayed")).toBeNull();
  });

  it("draws rows with the height the real rows use", () => {
    render(<SkeletonRows rows={3} />);
    const rows = container.querySelectorAll(`.${ROW_CLASS.regular.split(" ")[0]}`);
    expect(rows).toHaveLength(3);
    render(<SkeletonRows rows={2} compact />);
    expect(container.querySelectorAll(`.${ROW_CLASS.compact.split(" ")[0]}`)).toHaveLength(2);
  });

  it("gives a row a second line only when the real row has one", () => {
    render(<SkeletonRows rows={1} />);
    const plain = container.querySelectorAll('[data-slot="skeleton"]').length;
    render(<SkeletonRows rows={1} meta />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBe(plain + 1);
  });

  it("lays properties out on the real row height", () => {
    render(<SkeletonProperties rows={4} />);
    expect(container.querySelectorAll(`.${PROPERTY_ROW.split(" ")[0]}`)).toHaveLength(8);
  });
});
