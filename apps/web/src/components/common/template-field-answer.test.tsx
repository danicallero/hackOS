import { describe, expect, it } from "vitest";
import type { TemplateField } from "@/lib/applications";
import { pageText, setupScreen, text } from "@/test/screen";
import { TemplateFieldAnswer } from "./template-field-answer";

const screen = setupScreen();
const everywhere = (value: string) => ({ en: value, es: value, gl: value });
const show = (kind: string, value: unknown, extra: Partial<TemplateField> = {}) =>
  screen.open(
    <dl>
      <TemplateFieldAnswer
        field={
          {
            key: "q",
            kind,
            label: everywhere("Question"),
            required: true,
            ...extra,
          } as TemplateField
        }
        value={value}
        lang="en"
      />
    </dl>,
  );

describe("an answer to read (H13)", () => {
  it("shows the name of each option, and no control", async () => {
    await show("multiselect", ["a", "b"], {
      options: [
        { value: "a", label: everywhere("Vegan") },
        { value: "b", label: everywhere("Nuts") },
      ],
    });
    await screen.shows("Vegan, Nuts");
    expect(document.querySelector("dd input, dd button, dd textarea")).toBeNull();
  });

  it("looks up the name of a university", async () => {
    screen.net.reply("GET /api/public/universities", { universities: [{ id: 7, name: "UDC" }] });
    await show("university", 7);
    await screen.shows("UDC");
    expect(pageText()).not.toContain("7");
  });

  it("says when there is no answer, and tells it from a no", async () => {
    await show("text", "");
    await screen.shows(text("columnUnanswered"));
    await show("checkbox", false);
    await screen.shows(text("booleanNo"));
    expect(pageText()).not.toContain(text("columnUnanswered"));
  });

  it("links a web address", async () => {
    await show("text", "https://example.com/me", { validation: { text_condition: "url" } });
    await screen.shows("example.com");
    expect(document.querySelector("dd a")?.getAttribute("href")).toBe("https://example.com/me");
  });
});
