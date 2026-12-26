import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { ListPreview, usePreviewRow } from "./list-preview";

const dom = setupReactRoot();

function Row({ name }: { name: string }) {
  return (
    <div {...usePreviewRow(name)}>
      <a href={`/${name}`}>{name}</a>
    </div>
  );
}

function show(names: string[]) {
  act(() =>
    dom.root.render(
      <ListPreview
        label="Details"
        items={names}
        getKey={(name) => name}
        header="Name"
        title={(name) => name}
        renderPreview={(name) => `About ${name}`}
      >
        {names.map((name) => (
          <Row key={name} name={name} />
        ))}
      </ListPreview>,
    ),
  );
}

const panel = () => dom.container.querySelector("section")?.textContent;
const link = (name: string) => dom.container.querySelector<HTMLElement>(`a[href="/${name}"]`);
const point = (name: string) =>
  act(() => {
    link(name)?.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("ListPreview", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts on the first row and follows the pointer once it rests on one", () => {
    show(["ada", "bob", "cleo"]);
    expect(panel()).toContain("About ada");
    point("bob");
    expect(panel()).toContain("About ada");
    point("cleo");
    wait(100);
    expect(panel()).toContain("About cleo");
    expect(dom.container.querySelector("[data-previewed]")?.textContent).toBe("cleo");
  });

  it("follows the keyboard at once", () => {
    show(["ada", "bob"]);
    act(() => link("bob")?.focus());
    expect(panel()).toContain("About bob");
  });

  it("goes back to the first row when the one shown is gone, and hides with none", () => {
    show(["ada", "bob"]);
    act(() => link("bob")?.focus());
    show(["ada"]);
    expect(panel()).toContain("About ada");
    show([]);
    expect(panel()).toBeUndefined();
  });
});
