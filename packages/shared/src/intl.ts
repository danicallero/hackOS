/**
 * Dates, lists and names in the reader's language (H50). Chromium ships no Galician data for any
 * `Intl` class but `PluralRules`, and alone would answer in the browser's own language.
 */

/** Galician, then Spanish, for the `Intl` classes that have no helper here. */
export function intlLocales(locale: string | undefined): string[] | undefined {
  if (!locale) return undefined;
  return locale.startsWith("gl") ? [locale, "es-ES"] : [locale];
}

const missesGalician = (
  locale: string | undefined,
  intl: { supportedLocalesOf: (locales: string[]) => string[] },
) => Boolean(locale?.startsWith("gl")) && intl.supportedLocalesOf(["gl"]).length === 0;

/** The words of a Spanish date, long and short, as CLDR writes them in Galician. */
const GALICIAN: Record<string, Record<string, string>> = {
  month: {
    enero: "xaneiro",
    febrero: "febreiro",
    mayo: "maio",
    junio: "xuño",
    julio: "xullo",
    septiembre: "setembro",
    octubre: "outubro",
    noviembre: "novembro",
    diciembre: "decembro",
    ene: "xan.",
    feb: "feb.",
    mar: "mar.",
    abr: "abr.",
    may: "maio",
    jun: "xuño",
    jul: "xul.",
    ago: "ago.",
    sept: "set.",
    oct: "out.",
    nov: "nov.",
    dic: "dec.",
  },
  weekday: {
    lunes: "luns",
    miércoles: "mércores",
    jueves: "xoves",
    viernes: "venres",
    lun: "luns",
    mar: "mar.",
    mié: "mér.",
    jue: "xov.",
    vie: "ven.",
    sáb: "sáb.",
    dom: "dom.",
  },
};

const inGalician = (parts: { type: string; value: string }[]) =>
  parts.map(({ type, value }) => GALICIAN[type]?.[value] ?? value).join("");

export interface DateFormat {
  format: (date: Date | number) => string;
  formatRange: (from: Date | number, to: Date | number) => string;
}

export function dateFormat(
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): DateFormat {
  if (!missesGalician(locale, Intl.DateTimeFormat)) return new Intl.DateTimeFormat(locale, options);
  const spanish = new Intl.DateTimeFormat("es-ES", options);
  return {
    format: (date) => inGalician(spanish.formatToParts(date)),
    formatRange: (from, to) => inGalician(spanish.formatRangeToParts(from, to)),
  };
}

function conjunction(locale: string, names: string[]): string {
  if (locale.startsWith("gl")) return " e ";
  if (locale.startsWith("es")) return /^h?i(?!e)/i.test(names.at(-1) ?? "") ? " e " : " y ";
  return names.length > 2 ? ", and " : " and ";
}

/** "Ana, Brais e Carme". Hermes, the engine of the phone app, has no `Intl.ListFormat`. */
export function joinNames(locale: string, names: string[]): string {
  const ListFormat: typeof Intl.ListFormat | undefined = Intl.ListFormat;
  if (ListFormat && !missesGalician(locale, ListFormat))
    return new ListFormat(locale, { type: "conjunction" }).format(names);
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")}${conjunction(locale, names)}${names.at(-1)}`;
}
