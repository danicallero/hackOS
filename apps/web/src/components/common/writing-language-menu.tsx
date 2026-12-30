"use client";

import { joinNames } from "@hackos/shared/intl";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/csr/ArrowsLeftRight";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { Dot } from "@/components/common/dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { type Translate, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
import type { Language } from "@/lib/types";

export function languageLabel(language: Language, t: Translate): string {
  return t(language === "es" ? "spanishTag" : language === "gl" ? "galicianTag" : "englishTag");
}

/** Inside a sentence only English writes a language with a capital. */
export function languageInSentence(language: Language, t: Translate, reader: Language): string {
  const label = languageLabel(language, t);
  return reader === "en" ? label : label.toLowerCase();
}

export function WritingLanguageMenu({
  field,
  writing,
  onWriting,
  filled,
  onTranslate,
  translateLabel,
  move,
  modified = false,
  disabled = false,
  size,
  flush,
}: {
  /** The field it sits beside, for screen readers, when a form shows the menu in several. */
  field?: string;
  writing: Language;
  onWriting: (language: Language) => void;
  filled: ReadonlySet<Language>;
  onTranslate?: () => void;
  /** When it does more than translate this text. */
  translateLabel?: string;
  /** Files the text under the language it is really in; with text already there, both swap. */
  move?: { written: ReadonlySet<Language>; onMove: (to: Language) => void };
  /** The text changed since it was last translated: the action comes out of the menu. */
  modified?: boolean;
  disabled?: boolean;
  size?: "xs";
  /** Its text ends where the field under it does. */
  flush?: "end";
}) {
  const { t, language: reader } = useLocale();
  const missing = filled.size > 0 ? LANGS.filter((language) => !filled.has(language)) : [];
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          data-writing-language
          variant="ghost"
          size={size}
          flush={flush}
          disabled={disabled}
          className="text-muted-foreground gap-(--space-related)"
        >
          <TranslateIcon aria-hidden="true" className="size-4" />
          <span className="sr-only">
            {field ? `${field}, ` : null}
            {t("writingLanguage")}:{" "}
          </span>
          <span className="text-xs">{writing.toUpperCase()}</span>
          {missing.length > 0 ? (
            <Dot
              role="img"
              aria-label={t("missingInLanguages", {
                languages: joinNames(
                  reader,
                  missing.map((language) => languageInSentence(language, t, reader)),
                ),
              })}
            />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={writing}
          onValueChange={(language) => onWriting(language as Language)}
        >
          {LANGS.map((language) => (
            <DropdownMenuRadioItem key={language} value={language}>
              {missing.includes(language)
                ? t("languageMissing", { language: languageLabel(language, t) })
                : languageLabel(language, t)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {onTranslate ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onTranslate}>
              <SparkleIcon aria-hidden="true" className="size-4" />
              {translateLabel ?? t("toastTranslate")}
            </DropdownMenuItem>
          </>
        ) : null}
        {move?.written.has(writing) ? (
          <>
            <DropdownMenuSeparator />
            {LANGS.filter((language) => language !== writing).map((language) => (
              <DropdownMenuItem key={language} onSelect={() => move.onMove(language)}>
                <ArrowsLeftRightIcon aria-hidden="true" className="size-4" />
                {t(move.written.has(language) ? "swapTextWithLanguage" : "textIsInLanguage", {
                  language: languageInSentence(language, t, reader),
                })}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <div className="flex shrink-0 items-center">
      {onTranslate && modified ? (
        <IconButton
          variant="ghost"
          size={size === "xs" ? "icon-xs" : "icon"}
          label={[translateLabel ?? t("translateText"), field].filter(Boolean).join(", ")}
          disabled={disabled}
          onClick={onTranslate}
        >
          <SparkleIcon aria-hidden="true" />
        </IconButton>
      ) : null}
      {menu}
    </div>
  );
}
