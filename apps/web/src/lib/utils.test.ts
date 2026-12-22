import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn radius tokens", () => {
  it("lets a field radius override a component's default radius", () => {
    expect(cn("rounded-full px-4", "rounded-control")).toBe("px-4 rounded-control");
  });

  it("lets a caller restore the pill radius over a field radius", () => {
    expect(cn("rounded-control", "rounded-button")).toBe("rounded-button");
  });
});

describe("cn control height tokens (H55)", () => {
  it("lets a call site replace a control-sized dimension", () => {
    expect(cn("h-control px-5", "h-24")).toBe("px-5 h-24");
    expect(cn("size-control", "size-12")).toBe("size-12");
    expect(cn("min-h-control-lg", "min-h-0")).toBe("min-h-0");
    expect(cn("h-24", "h-control-xs")).toBe("h-control-xs");
  });
});
