import type { Question } from "@hackos/shared/questions";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { judgingDemoHref, openJudgingDemo, readJudgingDemoForm } from "./judging-demo-form";

const label = { en: "Impact", es: "Impacto", gl: "Impacto" };
const panel: Question[] = [{ key: "impact", kind: "scale", label, min: 1, max: 5, required: true }];
const form = { title: "Best hack", questions: panel };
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
  expect(openJudgingDemo(form)).toBe(true);
  expect(stored.size).toBe(0);
  expect(readJudgingDemoForm(params)).toBeNull();
  stored = inNewTab;
  expect(readJudgingDemoForm(params)).toEqual(form);
});

it("reports a blocked tab", () => {
  vi.mocked(window.open).mockReturnValue(null);
  expect(openJudgingDemo(form)).toBe(false);
});

it("uses the demo's own form when none was asked for, and refuses a broken one", () => {
  stored.set("judging-demo-form", JSON.stringify(form));
  expect(readJudgingDemoForm(new URLSearchParams())).toBeUndefined();
  stored.set("judging-demo-form", '{"questions":[{"key":"x"}]}');
  expect(readJudgingDemoForm(new URLSearchParams("form=builder"))).toBeNull();
});

it("opens the demo's own form while there are no questions", () => {
  expect(openJudgingDemo({ title: "Best hack", questions: [] })).toBe(true);
  expect(window.open).toHaveBeenCalledWith("/judging/demo", "_blank");
  expect(stored.size).toBe(0);
});

it("carries a room's form in the same tab, or none if the demo could not show it", () => {
  const href = judgingDemoHref(form);
  expect(readJudgingDemoForm(new URL(String(href), "http://x").searchParams)).toEqual(form);
  expect(judgingDemoHref({ questions: [] })).toBeNull();
  expect(judgingDemoHref({ questions: [...panel, ...panel] })).toBeNull();
});
