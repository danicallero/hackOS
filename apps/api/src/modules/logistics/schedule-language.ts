import type { Language } from "@hackos/shared/locale";
import type { ScheduleTranslation, ScheduleTranslationChanges } from "@hackos/shared/schedule-form";

/** H50: `title` and `description` are written in `primaryLanguage`; the maps hold the others. */
export interface ScheduleTexts {
  title: string;
  description: string | null;
  primaryLanguage: Language;
  titleI18n: Record<string, string>;
  descriptionI18n: Record<string, string | null>;
}

type ByLanguage = Partial<Record<Language, ScheduleTranslation>>;

export function scheduleTextsOf(row: Record<string, unknown>): ScheduleTexts {
  return {
    title: row.title as string,
    description: (row.description as string | null) ?? null,
    primaryLanguage: row.primary_language as Language,
    titleI18n: (row.title_i18n as Record<string, string> | null) ?? {},
    descriptionI18n: (row.description_i18n as Record<string, string | null> | null) ?? {},
  };
}

function byLanguage(stored: ScheduleTexts): ByLanguage {
  const texts: ByLanguage = {};
  for (const [language, title] of Object.entries(stored.titleI18n))
    texts[language as Language] = { title };
  for (const [language, description] of Object.entries(stored.descriptionI18n))
    texts[language as Language] = { ...texts[language as Language], description };
  texts[stored.primaryLanguage] = { title: stored.title, description: stored.description };
  return texts;
}

function fromLanguages(texts: ByLanguage, primaryLanguage: Language): ScheduleTexts {
  const { [primaryLanguage]: primary, ...others } = texts;
  const entries = Object.entries(others) as [Language, ScheduleTranslation][];
  return {
    title: primary?.title ?? "",
    description: primary?.description ?? null,
    primaryLanguage,
    titleI18n: Object.fromEntries(
      entries.flatMap(([language, text]) => (text.title ? [[language, text.title]] : [])),
    ),
    descriptionI18n: Object.fromEntries(
      entries.flatMap(([language, text]) =>
        text.description === undefined ? [] : [[language, text.description]],
      ),
    ),
  };
}

/** Fields merge one by one, so correcting a title keeps its description. */
export function mergeTranslations(stored: ScheduleTexts, translations: ByLanguage): ScheduleTexts {
  const texts = byLanguage(stored);
  for (const [language, text] of Object.entries(translations) as [Language, ScheduleTranslation][])
    texts[language] = {
      title: text.title ?? texts[language]?.title,
      description: text.description === undefined ? texts[language]?.description : text.description,
    };
  return fromLanguages(texts, stored.primaryLanguage);
}

/**
 * H50: a new title makes its language the primary one and keeps the previous text as a
 * translation. A title that was already stored moves nothing, however the form was opened.
 */
export function editScheduleTexts(
  stored: ScheduleTexts,
  edit: {
    title?: string;
    description?: string | null;
    /** What the client says the text is written in. */
    language?: Language;
    /** The editor's account language, for released apps that say nothing. */
    assumedLanguage: Language | null;
    /** Each language replaces what it had; null removes it. */
    translations?: ScheduleTranslationChanges;
  },
): ScheduleTexts {
  const texts = byLanguage(stored);
  const { primaryLanguage } = stored;
  let written = edit.language ?? primaryLanguage;
  let next = primaryLanguage;
  if (edit.title !== undefined) {
    written = edit.language ?? edit.assumedLanguage ?? primaryLanguage;
    if (edit.title !== texts[written]?.title) {
      if (!edit.language && edit.title === stored.title) written = primaryLanguage;
      else next = written;
    }
  }
  if (edit.title !== undefined || edit.description !== undefined)
    texts[written] = {
      title: edit.title ?? texts[written]?.title,
      description: edit.description === undefined ? texts[written]?.description : edit.description,
    };

  const changes = Object.entries(edit.translations ?? {}) as [
    Language,
    ScheduleTranslation | null,
  ][];
  for (const [language, text] of changes) {
    if (text === null) {
      // The last title stays: an item always has one.
      if (language === written || !texts[written]?.title) continue;
      delete texts[language];
      if (language === next) next = written;
    } else {
      const title = text.title ?? (language === next ? texts[language]?.title : undefined);
      texts[language] = { ...text, title };
    }
  }
  return fromLanguages(texts, next);
}
