import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { handOverCard, useCardArrival } from "./card-handover";

const reducedMotion = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
});

function Card() {
  useCardArrival();
  return null;
}

it("starts animating as soon as the next card is there", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  reducedMotion(false);
  let captured: Promise<void> | undefined;
  document.startViewTransition = ((update: () => Promise<void>) => {
    captured = update();
    return { ready: captured };
  }) as unknown as typeof document.startViewTransition;
  const root = createRoot(document.createElement("div"));
  const update = vi.fn();
  handOverCard(update);
  expect(update).toHaveBeenCalledOnce();
  const settled = vi.fn();
  void captured?.then(settled);
  await Promise.resolve();
  expect(settled).not.toHaveBeenCalled();
  await act(async () => root.render(<Card />));
  expect(settled).toHaveBeenCalled();
  await act(async () => root.unmount());
});

it("only updates without support or with reduced motion", () => {
  reducedMotion(false);
  const update = vi.fn();
  handOverCard(update);
  document.startViewTransition = vi.fn() as unknown as typeof document.startViewTransition;
  reducedMotion(true);
  handOverCard(update);
  expect(update).toHaveBeenCalledTimes(2);
  expect(document.startViewTransition).not.toHaveBeenCalled();
});
