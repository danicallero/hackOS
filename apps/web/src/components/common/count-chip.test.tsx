import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { CountChip } from "./count-chip";

// H72: pills keep their digits on the neighbouring text baseline.
describe("CountChip", () => {
  it("is an inline-flex pill whose digits are plain text", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<CountChip>18</CountChip>));
    const chip = container.querySelector("[data-slot=count-chip]");
    expect(chip?.className).toContain("inline-flex");
    expect(chip?.className).toContain("pt-[2px]");
    expect(chip?.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    act(() => root.unmount());
  });
});
