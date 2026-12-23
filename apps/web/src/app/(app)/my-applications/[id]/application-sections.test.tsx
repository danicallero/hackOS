import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateField } from "@/lib/applications";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
  pickText: (text: Record<string, string> | string) =>
    typeof text === "string" ? text : (text.en ?? ""),
}));

import { ApplicationAnswers, ApplicationTimeline } from "./application-sections";

const field = (key: string, kind: string, extra: Partial<TemplateField> = {}) =>
  ({ key, kind, required: false, label: { en: `Q ${key}` }, ...extra }) as TemplateField;

describe("applicant application read view (H12, H15)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("reads submitted answers as question and answer pairs, never as inputs", () => {
    act(() =>
      root.render(
        <ApplicationAnswers
          template={[
            field("motivation", "textarea"),
            field("size", "select", {
              options: [{ value: "m", label: { en: "Medium", es: "Medium", gl: "Medium" } }],
            }),
            field("rules", "checkbox"),
            field("skipped", "text"),
            field("github", "text", { validation: { text_condition: "url" } }),
          ]}
          sections={[]}
          title="Answers"
          values={{
            motivation: "Build things",
            size: "m",
            rules: true,
            github: "https://github.com/example",
          }}
        />,
      ),
    );
    expect(container.querySelectorAll("input, textarea, select, button")).toHaveLength(0);
    const pairs = [...container.querySelectorAll("dl > div")].map((pair) => [
      pair.querySelector("dt")?.textContent,
      pair.querySelector("dd")?.textContent,
    ]);
    expect(pairs).toEqual([
      ["Q motivation", "Build things"],
      ["Q size", "Medium"],
      ["Q rules", "yesLabel"],
      ["Q github", "https://github.com/example opensInNewTab"],
    ]);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("https://github.com/example");
  });

  it("says when nothing was answered", () => {
    act(() =>
      root.render(
        <ApplicationAnswers
          template={[field("a", "text")]}
          sections={[]}
          values={{}}
          title="Answers"
        />,
      ),
    );
    expect(container.textContent).toContain("noAnswersSaved");
  });

  it("marks the step the application is at, not the next one", () => {
    const steps = (status: string, submitted: string | null) => {
      act(() =>
        root.render(
          <ApplicationTimeline
            response={
              { status, submitted_at: submitted } as Parameters<
                typeof ApplicationTimeline
              >[0]["response"]
            }
          />,
        ),
      );
      return container.querySelector('[aria-current="step"]')?.textContent;
    };
    expect(steps("draft", null)).toBe("1timelineApplication");
    expect(steps("review", "2026-10-30")).toBe("2review");
    expect(steps("accepted", "2026-10-30")).toBe("3timelinePlace");
    expect(steps("confirmed", "2026-10-30")).toBeUndefined();
  });
});
