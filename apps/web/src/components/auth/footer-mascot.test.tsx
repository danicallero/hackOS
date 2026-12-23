import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { CardMascot, FooterMascot } from "./footer-mascot";

const animate = vi.fn();
let host: HTMLElement;
let unmount: () => Promise<void>;

async function mount(reducedMotion: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <>
        <input type="email" />
        <input type="password" />
        <FooterMascot />
        <CardMascot />
      </>,
    ),
  );
  unmount = async () => act(async () => root.unmount());
}

const field = (type: string) => host.querySelector<HTMLInputElement>(`input[type=${type}]`);
const casts = () =>
  [...host.querySelectorAll<HTMLElement>(".auth-cast")].map((cast) => cast.dataset.eyes);
const type = (input: HTMLInputElement | null) =>
  act(async () => {
    if (!input) return;
    input.focus();
    input.value += "a";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  Element.prototype.animate = animate;
  host = document.body.appendChild(document.createElement("div"));
});
afterEach(async () => {
  await unmount();
  host.remove();
  animate.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shuts every mascot's eyes at a hidden password, with one quick look after typing", async () => {
  await mount(false);
  expect(BRAND_ARTWORK).not.toBeNull();
  await type(field("email"));
  expect(casts()).toEqual(["open", "open"]);
  await act(async () => {
    field("password")?.focus();
    vi.advanceTimersByTime(5_000);
  });
  expect(casts()).toEqual(["closed", "closed"]);
  await type(field("password"));
  expect(casts()).toEqual(["closed", "closed"]);
  await act(async () => vi.advanceTimersByTime(2_300));
  expect(casts()).toEqual(["peek", "peek"]);
  await act(async () => vi.advanceTimersByTime(1_000));
  expect(casts()).toEqual(["closed", "closed"]);
});

it("keeps looking at a password the person chose to show", async () => {
  await mount(false);
  const password = field("password");
  if (password) password.type = "text";
  await type(field("text"));
  expect(casts()).toEqual(["open", "open"]);
});

it.each([
  { reducedMotion: false, moves: true },
  { reducedMotion: true, moves: false },
])("jumps with each key: $moves, reduced motion: $reducedMotion", async ({
  reducedMotion,
  moves,
}) => {
  await mount(reducedMotion);
  await type(field("email"));
  await type(field("email"));
  expect(animate.mock.calls.length > 0).toBe(moves);
});
