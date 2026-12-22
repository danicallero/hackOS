"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type Translate, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

const LANGUAGES = ["es", "gl", "en"] as const satisfies readonly Language[];

function languageLabel(language: Language, t: Translate): string {
  return t(language === "es" ? "spanishTag" : language === "gl" ? "galicianTag" : "englishTag");
}

export function WritingLanguageMenu({
  writing,
  onWriting,
  filled,
  canTranslate = false,
  translating = false,
  onTranslate,
  disabled = false,
  size,
}: {
  writing: Language;
  onWriting: (language: Language) => void;
  filled: ReadonlySet<Language>;
  canTranslate?: boolean;
  translating?: boolean;
  onTranslate?: () => void;
  disabled?: boolean;
  size?: "xs";
}) {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={size}
          disabled={disabled}
          className="text-muted-foreground gap-(--space-related)"
        >
          <TranslateIcon aria-hidden="true" className="size-4" />
          <span className="sr-only">{t("writingLanguage")}: </span>
          <span className="text-xs uppercase">{writing}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LANGUAGES.map((language) => (
          <DropdownMenuItem key={language} onSelect={() => onWriting(language)}>
            <span className="flex-1">{languageLabel(language, t)}</span>
            {filled.has(language) ? (
              <span
                role="img"
                aria-label={t("languageHasContent")}
                className="bg-primary size-1.5 rounded-full"
              />
            ) : null}
            {language === writing ? <CheckIcon aria-hidden="true" className="size-4" /> : null}
          </DropdownMenuItem>
        ))}
        {onTranslate && (canTranslate || translating) ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={translating || !canTranslate}
              onSelect={(event) => {
                event.preventDefault();
                onTranslate();
              }}
            >
              {t("translateAutomatically")}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
