import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Avatar, AvatarBadge, AvatarFallback } from "./avatar";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("Avatar", () => {
  it.each(["sm", "default", "lg"] as const)("keeps the %s badge outside any clipping ancestor", (size) => {
    const host = document.createElement("div");
    document.body.append(host);
    act(() =>
      createRoot(host).render(
        <Avatar size={size}>
          <AvatarFallback>{"AB"}</AvatarFallback>
          <AvatarBadge />
        </Avatar>,
      ),
    );
    let node = host.querySelector("[data-slot=avatar-badge]")?.parentElement;
    expect(node).not.toBeNull();
    while (node && node !== host) {
      expect(node.className).not.toContain("overflow-hidden");
      node = node.parentElement;
    }
  });
});
