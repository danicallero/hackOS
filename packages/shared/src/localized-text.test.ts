import { describe, expect, it } from "vitest";
import { resolveLocation, resolveRoom, resolveScheduleText } from "./localized-text.js";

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
    ).toEqual({ title: "Título base", description: "Descrición en galego", location: null });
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
    ).toEqual({ title: "Título galego", description: "English description", location: null });
  });
});

describe("places (H29, H48)", () => {
  it("answers with the plain text for a blank language and for an older payload", () => {
    const locationI18n = { en: "Main hall", es: "Salón de actos", gl: "" };
    expect(resolveLocation({ location: "Main hall", locationI18n }, "es")).toBe("Salón de actos");
    expect(resolveLocation({ location: "Main hall", locationI18n }, "gl")).toBe("Main hall");
    expect(resolveLocation({ location: "Room 1" }, "gl")).toBe("Room 1");
    expect(resolveLocation({}, "gl")).toBeNull();
  });

  it("localizes a room and keeps its other fields", () => {
    const room = { id: 3, name: "Room B", name_i18n: { en: "Room B", es: "Sala B", gl: "" } };
    expect(resolveRoom(room, "es")).toMatchObject({ id: 3, name: "Sala B", location: null });
  });
});
