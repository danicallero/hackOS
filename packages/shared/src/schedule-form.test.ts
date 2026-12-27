import { describe, expect, it } from "vitest";
import {
  moveScheduleText,
  prepareScheduleSubmission,
  type ScheduleInput,
  savedScheduleTexts,
  scheduleTextsIn,
} from "./schedule-form.js";

describe("prepareScheduleSubmission", () => {
  const base: ScheduleInput = {
    title: "",
    description: null,
    titleLanguage: "es",
    locationI18n: { en: "", es: "", gl: "" },
    type: null,
    requiresScan: false,
    audiences: [],
    publishAt: null,
    contactNote: null,
    notes: null,
    startsAt: "2026-10-12T10:00:00.000Z",
    endsAt: "2026-10-12T11:00:00.000Z",
    visibility: "hidden",
  };

  it("accepts the editor's own language alone", () => {
    expect(prepareScheduleSubmission({ ...base, title: "Apertura" }, {})?.values.title).toBe(
      "Apertura",
    );
  });

  it("promotes a single filled translation when the editor's language is blank", () => {
    const result = prepareScheduleSubmission(base, {
      gl: { title: "Abertura", description: "Benvida" },
      en: { title: "" },
    });
    expect(result?.values).toMatchObject({
      title: "Abertura",
      description: "Benvida",
      titleLanguage: "gl",
    });
    expect(result?.translations).toEqual({});
  });

  it("rejects an entry with no title in any language", () => {
    expect(prepareScheduleSubmission(base, { es: { description: "Solo texto" } })).toBeNull();
  });

  it("removes what a language had only when the form opened with it", () => {
    const stored = {
      values: { ...base, title: "Opening" },
      translations: { gl: { title: "Abertura" } },
    };
    const moved = moveScheduleText(stored, "es", "en");
    const saved = prepareScheduleSubmission(moved.values, moved.translations, stored);
    expect(saved?.values).toMatchObject({ title: "Abertura", titleLanguage: "gl" });
    expect(saved?.changes).toEqual({ en: { title: "Opening" }, es: null });
    expect(prepareScheduleSubmission(moved.values, moved.translations)?.changes).toEqual({
      en: { title: "Opening" },
    });
  });
});

describe("a text filed under the wrong language (H50)", () => {
  const form = {
    values: { title: "Opening", description: "Doors at ten", titleLanguage: "es" as const },
    translations: { gl: { title: "Abertura" } },
  };

  it("moves title and description and keeps the other translations", () => {
    expect(moveScheduleText(form, "es", "en")).toEqual({
      values: { title: "", description: "", titleLanguage: "es" },
      translations: {
        gl: { title: "Abertura" },
        en: { title: "Opening", description: "Doors at ten" },
      },
    });
  });

  it("swaps the texts when the other language has its own, losing neither", () => {
    expect(moveScheduleText(form, "es", "gl")).toEqual({
      values: { title: "Abertura", description: "", titleLanguage: "es" },
      translations: { gl: { title: "Opening", description: "Doors at ten" } },
    });
  });

  it("moves between two languages that are not the form's own", () => {
    expect(moveScheduleText(form, "gl", "en")).toEqual({
      values: form.values,
      translations: { en: { title: "Abertura" } },
    });
  });

  it("tells the same texts around another language", () => {
    expect(scheduleTextsIn(form, "gl")).toEqual({
      values: { title: "Abertura", description: "", titleLanguage: "gl" },
      translations: { es: { title: "Opening", description: "Doors at ten" } },
    });
  });
});

describe("savedScheduleTexts (H50, #2089)", () => {
  const item = {
    title: "Opening",
    primaryLanguage: "en",
    titleI18n: { es: "Apertura" },
    description: null,
    descriptionI18n: { es: "Sin original" },
    location: "Room 2",
    locationI18n: null,
  } as const;

  it("reads every text by language, a location of one text in the activity's own", () => {
    expect(savedScheduleTexts(item)).toEqual([
      { key: "title", values: { es: "Apertura", gl: "", en: "Opening" } },
      { key: "location", values: { es: "", gl: "", en: "Room 2" } },
    ]);
  });

  it("adds the description once it exists in the activity's own language", () => {
    const texts = savedScheduleTexts({ ...item, location: null, description: "Doors at ten" });
    expect(texts.map((text) => text.key)).toEqual(["title", "description"]);
    expect(texts[1]?.values).toEqual({ es: "Sin original", gl: "", en: "Doors at ten" });
  });
});
