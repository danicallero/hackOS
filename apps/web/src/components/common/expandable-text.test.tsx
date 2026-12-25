import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExpandableText } from "./expandable-text";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("cuts only text over the limit, so nothing is hidden without a way to open it (H44)", () => {
  act(() => root.render(<ExpandableText text={"a".repeat(240)} />));
  expect(queryByRole(host, "button")).toBeNull();
  expect(host.querySelector("p")?.className).not.toContain("line-clamp");

  act(() => root.render(<ExpandableText text={"a".repeat(241)} />));
  const button = getByRole(host, "button", { name: "showMore", expanded: false });
  expect(host.querySelector("p")?.className).toContain("line-clamp-3");
  act(() => button.click());
  expect(getByRole(host, "button", { name: "showLess", expanded: true })).toBe(button);
  expect(host.querySelector("p")?.className).not.toContain("line-clamp");
});
