import { describe, expect, it } from "vitest";
import type { Language } from "./locale.js";
import { misfiledLanguage, misfiledTexts } from "./misfiled-text.js";

describe("misfiledLanguage (H50)", () => {
  it.each<[string, Language, Language]>([
    ["Opening ceremony", "es", "en"],
    ["Dinner and networking", "gl", "en"],
    ["How to build your first robot", "es", "en"],
    ["Cena y entrega de premios", "en", "es"],
    ["Cea, peche e entrega dos premios", "es", "gl"],
    ["Desayuno y acreditación en el patio", "gl", "es"],
    ["Obradoiro de cerámica na sala azul", "es", "gl"],
  ])("reads %j, filed as %s, as %s", (text, filedAs, writtenIn) => {
    expect(misfiledLanguage(text, filedAs)).toBe(writtenIn);
  });

  const languages: Language[] = ["es", "gl", "en"];
  it.each([
    "HackUDC",
    "Kahoot",
    "Networking",
    "Workshop",
    "Lunch",
    "Coffee break",
    "Demo day",
    "Hacking Night",
    "Git & GitHub",
    "Speed dating",
    "Inauguración",
    "El Corte",
    "Women in Tech",
    "Rock and Roll",
    "The Lord of the Rings",
    "Los del Río",
    "Check-in",
    "Pizza",
    "",
  ])("never flags %j", (text) => {
    for (const language of languages) expect(misfiledLanguage(text, language)).toBeNull();
  });

  it.each<[string, Language]>([
    ["Charla de The New York Times y preguntas", "es"],
    ["Taller: how to build the future", "es"],
    ["Presentación de proyectos", "gl"],
    ["Bring your own device: seguridad para todos", "es"],
    ["Talk by El País and Los del Río", "en"],
    ["Os esperamos con comida e bebida", "es"],
  ])("leaves %j in %s alone: it has words of its own", (text, filedAs) => {
    expect(misfiledLanguage(text, filedAs)).toBeNull();
  });
});

describe("misfiledTexts", () => {
  const texts = (title: Partial<Record<Language, string>>, description = "") => [
    { field: "title", values: { es: "", gl: "", en: "", ...title } },
    { field: "description", values: { es: description, gl: "", en: "" } },
  ];

  it("lets the description speak for a title that says nothing", () => {
    expect(misfiledTexts(texts({ es: "Kahoot" }))).toEqual([]);
    expect(misfiledTexts(texts({ es: "Kahoot" }, "Bring your phone and meet the others"))).toEqual([
      { filedAs: "es", writtenIn: "en" },
    ]);
  });

  it("does not flag a title kept in its original language everywhere", () => {
    const title = "The Future of Robots";
    expect(misfiledTexts(texts({ es: title, gl: title, en: title }))).toEqual([]);
  });

  it("flags both sides of two swapped texts", () => {
    expect(misfiledTexts(texts({ es: "Opening ceremony", en: "Cena y bienvenida" }))).toEqual([
      { filedAs: "es", writtenIn: "en" },
      { filedAs: "en", writtenIn: "es" },
    ]);
  });
});
