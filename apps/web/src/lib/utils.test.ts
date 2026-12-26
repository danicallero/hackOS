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

describe("cn type roles (H72)", () => {
  it("lets a role replace the size, weight and line height before it", () => {
    expect(cn("text-sm leading-none font-medium", "type-label")).toBe("type-label");
    expect(cn("type-row-title", "type-label")).toBe("type-label");
  });

  it("replaces a colour only with a role that has one", () => {
    expect(cn("text-foreground", "type-meta")).toBe("type-meta");
    expect(cn("text-destructive", "type-row-title")).toBe("text-destructive type-row-title");
  });

  it("keeps the utility a caller adds after a role", () => {
    expect(cn("type-figure", "text-4xl")).toBe("type-figure text-4xl");
    expect(cn("type-meta", "text-foreground")).toBe("type-meta text-foreground");
  });
});
