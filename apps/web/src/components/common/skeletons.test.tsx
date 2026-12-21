import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_PLOT_HEIGHT, CHART_TITLE_ROW } from "./chart-panel";
import { KPI_CELL, KPI_CONTEXT, KPI_LABEL, KPI_STRIP, KPI_VALUE } from "./kpi-strip";
import { TOOLBAR_SEARCH } from "./list-toolbar";
import { ROW_CLASS, SECTION_TITLE_ROW } from "./page-section";
import { PROPERTY_ROW } from "./property-list";
import { QR_SIZE, SkeletonQrCode } from "./qr-code";
import {
  SkeletonCardGrid,
  SkeletonCell,
  SkeletonChartPanel,
  SkeletonIdentity,
  SkeletonKpiStrip,
  SkeletonPage,
  SkeletonProperties,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
  SkeletonToolbar,
} from "./skeletons";

const classes = (value: string) => value.split(" ").filter(Boolean);
const hasAll = (element: Element | null, value: string) =>
  element !== null && classes(value).every((name) => element.classList.contains(name));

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

  it("draws a KPI strip from the strip's own cell classes", () => {
    render(<SkeletonKpiStrip items={4} />);
    const strip = container.firstElementChild;
    expect(hasAll(strip, KPI_STRIP)).toBe(true);
    const cells = container.querySelectorAll(`.${classes(KPI_CELL)[0]}`);
    expect(cells).toHaveLength(4);
    for (const cell of cells) {
      expect(hasAll(cell, KPI_CELL)).toBe(true);
      expect(hasAll(cell.children[0], KPI_LABEL)).toBe(true);
      expect(hasAll(cell.children[1], KPI_VALUE)).toBe(true);
      expect(hasAll(cell.children[2], KPI_CONTEXT)).toBe(true);
    }
  });

  it("draws a chart panel with the real title row and the default plot height", () => {
    render(<SkeletonChartPanel className="loading-delayed" />);
    const panel = container.firstElementChild as HTMLElement;
    expect(panel.getAttribute("aria-hidden")).toBe("true");
    expect(panel.classList.contains("loading-delayed")).toBe(true);
    expect(hasAll(panel.children[0], CHART_TITLE_ROW)).toBe(true);
    const plot = panel.querySelector<HTMLElement>("[data-slot='skeleton'][style]");
    expect(plot?.style.height).toBe(`${CHART_PLOT_HEIGHT}px`);
  });

  it("draws the toolbar's search at the width the real one has", () => {
    render(<SkeletonToolbar filters={2} />);
    const blocks = container.querySelectorAll("[data-slot='skeleton']");
    expect(blocks).toHaveLength(3);
    expect(hasAll(blocks[0], TOOLBAR_SEARCH)).toBe(true);
  });

  it("draws the requested cards, each with a cover", () => {
    render(<SkeletonCardGrid cards={3} className="grid" />);
    expect(container.firstElementChild?.children).toHaveLength(3);
    expect(container.querySelectorAll(".aspect-video")).toHaveLength(3);
  });

  it("gives a prominent section the ruled heading row", () => {
    render(<SkeletonSection prominent />);
    expect(container.querySelector(`.${classes(SECTION_TITLE_ROW)[0]}`)).not.toBeNull();
    render(<SkeletonSection />);
    expect(container.querySelector(`.${classes(SECTION_TITLE_ROW)[0]}`)).toBeNull();
  });

  it("adds a trailing control and the list's hairlines only when asked", () => {
    render(<SkeletonRows rows={2} />);
    const plain = container.querySelectorAll("[data-slot='skeleton']").length;
    expect(container.firstElementChild?.classList.contains("border-y")).toBe(false);
    render(<SkeletonRows rows={2} trailing framed />);
    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBe(plain + 2);
    expect(container.firstElementChild?.classList.contains("border-y")).toBe(true);
  });

  it("marks a table cell's second line the way the row height rule looks for it", () => {
    render(<SkeletonCell meta />);
    expect(container.querySelector("[data-row-meta]")).not.toBeNull();
    render(<SkeletonCell />);
    expect(container.querySelector("[data-row-meta]")).toBeNull();
  });

  it("draws a code at the size the real one has", () => {
    render(<SkeletonQrCode />);
    expect((container.firstElementChild as HTMLElement).style.width).toBe(`${QR_SIZE}px`);
  });

  it("takes an identity header's avatar size from the caller", () => {
    render(<SkeletonIdentity avatar="size-20" lines={2} />);
    expect(container.querySelector(".size-20")).not.toBeNull();
    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(3);
  });

  it("announces a whole placeholder page once", () => {
    render(<SkeletonPage rows={2} />);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(container.querySelectorAll(".sr-only")).toHaveLength(1);
  });
});
