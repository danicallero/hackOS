import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { FooterMascot } from "./footer-mascot";

it("closes her eyes only while a hidden password has the focus", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {} }));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <>
        <input type="email" />
        <input type="password" />
        <FooterMascot />
      </>,
    ),
  );
  const closed = () =>
    host.querySelector("[data-part=eyes]")?.innerHTML.includes("M43.5 9.5c1.5") ?? false;
  const [email, password] = host.querySelectorAll("input");
  expect(BRAND_ARTWORK).not.toBeNull();
  await act(async () => email?.focus());
  expect(closed()).toBe(false);
  await act(async () => password?.focus());
  expect(closed()).toBe(true);
  await act(async () => email?.focus());
  expect(closed()).toBe(false);
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
