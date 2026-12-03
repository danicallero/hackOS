import type { Question } from "@hackos/shared/questions";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openJudgingDemo, readJudgingDemoForm } from "./judging-demo-form";

const label = { en: "Impact", es: "Impacto", gl: "Impacto" };
const panel: Question[] = [{ key: "impact", kind: "scale", label, min: 1, max: 5, required: true }];
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
    open: vi.fn(() => ({})),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("hands the form to the new tab and keeps none in the builder's", () => {
  let inNewTab = new Map<string, string>();
  let params = new URLSearchParams();
  vi.mocked(window.open).mockImplementation((url) => {
    inNewTab = new Map(stored);
    params = new URL(String(url), "http://x").searchParams;
    return {} as Window;
  });
  expect(openJudgingDemo(panel)).toBe(true);
  expect(stored.size).toBe(0);
  expect(readJudgingDemoForm(params)).toBeNull();
  stored = inNewTab;
  expect(readJudgingDemoForm(params)).toEqual(panel);
});

it("reports a blocked tab", () => {
  vi.mocked(window.open).mockReturnValue(null);
  expect(openJudgingDemo(panel)).toBe(false);
});

it("uses the demo's own form when none was asked for, and refuses a broken one", () => {
  stored.set("judging-demo-form", JSON.stringify(panel));
  expect(readJudgingDemoForm(new URLSearchParams())).toBeUndefined();
  stored.set("judging-demo-form", '[{"key":"x"}]');
  expect(readJudgingDemoForm(new URLSearchParams("form=builder"))).toBeNull();
});
