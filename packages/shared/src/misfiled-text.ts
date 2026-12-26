import { type ContentText, TRANSLATION_SOURCE_ORDER } from "@hackos/shared/translation";
import type { Language } from "./locale.js";

const words = (list: string) => new Set(list.split(" "));

/** Known words of each language. One that several share only shows what a text may be in. */
const KNOWN: Record<Language, ReadonlySet<string>> = {
  es: words(
    "y e o os da el los las del una unos al es muy pero más también con donde cuando hasta desde " +
      "sin hay de en para por que un se como cena desayuno comida cierre bienvenida ceremonia " +
      "apertura preguntas ropa taller charla llegada entrega inauguración presentación " +
      "presentaciones acreditación recogida premios proyectos",
  ),
  gl: words(
    "e o os da do das na nas unha ao aos ás é moi pero máis tamén coa cos onde cando ata dende " +
      "sen de en para por que un se como con cea almorzo xantar comida peche benvida cerimonia " +
      "apertura preguntas roupa taller charla chegada obradoiro entrega inauguración presentación " +
      "presentacións acreditación recollida premios proxectos",
  ),
  en: words(
    "the and of to with for from your our you we is are will at by this that how what when where " +
      "opening closing ceremony dinner lunch breakfast welcome talk talks questions arrival " +
      "registration winners awards bring meet learn build",
  ),
};

/** Names are full of these ("Los del Río", "The Lord of the Rings"): alone they prove nothing. */
const IN_NAMES = words("the and of to we you el los las del y do das na nas");

/** Two different words: one alone may be a name or a loan. */
const NEEDED = 2;

/**
 * H50: the language a text is clearly written in when it is not the one it is filed under. It
 * prefers to miss one: short titles, proper names and mixed texts answer null.
 */
export function misfiledLanguage(text: string, filedAs: Language): Language | null {
  const found = [...new Set(text.toLowerCase().match(/\p{L}+/gu) ?? [])];
  const candidates = TRANSLATION_SOURCE_ORDER.filter((language) => {
    if (language === filedAs) return false;
    if (found.some((word) => KNOWN[filedAs].has(word) && !KNOWN[language].has(word))) return false;
    const own = found.filter(
      (word) =>
        KNOWN[language].has(word) &&
        TRANSLATION_SOURCE_ORDER.every((other) => other === language || !KNOWN[other].has(word)),
    );
    return own.length >= NEEDED && own.some((word) => !IN_NAMES.has(word));
  });
  return candidates.length === 1 ? (candidates[0] as Language) : null;
}

export interface MisfiledText {
  filedAs: Language;
  writtenIn: Language;
}

/**
 * The title and the description of one language are judged together. The same words kept in
 * several languages on purpose, such as a talk's original title, are not a mistake.
 */
export function misfiledTexts(texts: readonly Pick<ContentText, "field" | "values">[]) {
  const written = texts.filter(({ field }) => field === "title" || field === "description");
  return TRANSLATION_SOURCE_ORDER.flatMap((filedAs): MisfiledText[] => {
    const own = written.filter(({ values }) => values[filedAs].trim());
    const writtenIn = misfiledLanguage(own.map(({ values }) => values[filedAs]).join(" "), filedAs);
    if (!writtenIn || own.some(({ values }) => values[filedAs] === values[writtenIn])) return [];
    return [{ filedAs, writtenIn }];
  });
}
