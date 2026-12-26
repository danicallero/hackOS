"use client";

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
  writing,
  onWriting,
  filled,
  onTranslate,
  move,
  modified = false,
  disabled = false,
  size,
  flush,
}: {
  writing: Language;
  onWriting: (language: Language) => void;
  filled: ReadonlySet<Language>;
  onTranslate?: () => void;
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
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={size}
          flush={flush}
          disabled={disabled}
          className="text-muted-foreground gap-(--space-related)"
        >
          <TranslateIcon aria-hidden="true" className="size-4" />
          <span className="sr-only">{t("writingLanguage")}: </span>
          <span className="text-xs">{writing.toUpperCase()}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={writing}
          onValueChange={(language) => onWriting(language as Language)}
        >
          {LANGS.map((language) => (
            <DropdownMenuRadioItem key={language} value={language}>
              <span className="flex-1">{languageLabel(language, t)}</span>
              {filled.has(language) ? (
                <Dot role="img" aria-label={t("languageHasContent")} />
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {onTranslate ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onTranslate}>
              <SparkleIcon aria-hidden="true" className="size-4" />
              {t("toastTranslate")}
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
          label={t("translateText")}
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
