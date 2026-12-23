import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { PageRow, PageSection, RowList } from "./page-section";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("keeps a row's state when a row appears above it", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (first: boolean) =>
    act(() =>
      root.render(
        <RowList>
          {first && <span>first</span>}
          <input />
        </RowList>,
      ),
    );
  render(false);
  const input = host.querySelector("input");
  render(true);
  expect(host.querySelector("input")).toBe(input);
  act(() => root.unmount());
});

it("keeps a row's actions outside its link", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <PageRow href="/record" title="Record" actions={<button type="button">Go</button>} />,
    ),
  );
  expect(host.querySelector("a")?.textContent).toBe("Record");
  expect(host.querySelector("a button")).toBeNull();
  expect(host.querySelector("button")?.textContent).toBe("Go");
  act(() => root.unmount());
});

it("reserves the arrow's place in a row with a status that opens nothing (#1867)", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const afterStatus = (href: string | null) => {
    act(() => root.render(<PageRow href={href} title="Record" status="Closed" />));
    return host.querySelector("[data-slot=row-status]")?.nextElementSibling;
  };
  expect(afterStatus("/record")?.classList.contains("size-4")).toBe(true);
  expect(afterStatus(null)?.classList.contains("size-4")).toBe(true);
  act(() => root.unmount());
});

it("shows the number of a section beside its title, and nothing for none", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (count: number) =>
    act(() =>
      root.render(
        <PageSection prominent title="Projects" count={count}>
          list
        </PageSection>,
      ),
    );
  render(2);
  expect(host.querySelector("h2")?.textContent).toBe("Projects");
  expect(host.querySelector("h2")?.nextElementSibling?.textContent).toBe("2");
  render(0);
  expect(host.querySelector("h2")?.nextElementSibling).toBeNull();
  act(() => root.unmount());
});

it("keeps the name, the number and the action of a section its view already names", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <PageSection
        prominent
        title="Reviews"
        namedBy="view"
        count={3}
        action={<button type="button">Open</button>}
      >
        list
      </PageSection>,
    ),
  );
  const heading = host.querySelector("h2");
  expect(heading?.className).toContain("sr-only");
  expect(host.querySelector("section")?.getAttribute("aria-labelledby")).toBe(heading?.id);
  for (const visible of [heading?.nextElementSibling, host.querySelector("button")])
    expect(visible?.closest(".sr-only")).toBeNull();
  act(() => root.unmount());
});
