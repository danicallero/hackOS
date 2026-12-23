"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { Dot } from "@/components/common/dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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

export function WritingLanguageMenu({
  writing,
  onWriting,
  filled,
  onTranslate,
  modified = false,
  disabled = false,
  size,
  flush,
}: {
  writing: Language;
  onWriting: (language: Language) => void;
  filled: ReadonlySet<Language>;
  onTranslate?: () => void;
  /** The text changed since it was last translated: the action comes out of the menu. */
  modified?: boolean;
  disabled?: boolean;
  size?: "xs";
  /** Its text ends where the field under it does. */
  flush?: "end";
}) {
  const { t } = useLocale();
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
        {LANGS.map((language) => (
          <DropdownMenuItem
            key={language}
            role="menuitemradio"
            aria-checked={language === writing}
            onSelect={() => onWriting(language)}
          >
            <span className="flex-1">{languageLabel(language, t)}</span>
            {filled.has(language) ? <Dot role="img" aria-label={t("languageHasContent")} /> : null}
            {language === writing ? <CheckIcon aria-hidden="true" className="size-4" /> : null}
          </DropdownMenuItem>
        ))}
        {onTranslate ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onTranslate}>
              <SparkleIcon aria-hidden="true" className="size-4" />
              {t("toastTranslate")}
            </DropdownMenuItem>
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
