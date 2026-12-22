import { describe, expect, it } from "vitest";
import { resolveScheduleText } from "./localized-text.js";

const item = {
  title: "Título base",
  description: "Descripción base",
  primaryLanguage: "es",
  titleI18n: {},
  descriptionI18n: {},
} as const;

describe("resolveScheduleText (H50)", () => {
  it("keeps a translated description when only the title translation is missing", () => {
    expect(
      resolveScheduleText({ ...item, descriptionI18n: { gl: "Descrición en galego" } }, "gl"),
    ).toEqual({ title: "Título base", description: "Descrición en galego" });
  });

  it("falls back per field through English and the canonical content", () => {
    expect(
      resolveScheduleText(
        {
          ...item,
          titleI18n: { gl: "Título galego" },
          descriptionI18n: { en: "English description" },
        },
        "gl",
      ),
    ).toEqual({ title: "Título galego", description: "English description" });
  });
});
