"use client";

import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguageChoice } from "@/hooks/use-language-choice";
import { languageName, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
import type { Language } from "@/lib/types";

/** The options of a menu, or of a submenu inside another one. */
export function LanguageMenuItems() {
  const { language, chooseLanguage } = useLanguageChoice();
  return (
    <DropdownMenuRadioGroup
      value={language}
      onValueChange={(value) => chooseLanguage(value as Language)}
    >
      {LANGS.map((item) => (
        <DropdownMenuRadioItem key={item} value={item}>
          {languageName(item)}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** For routes without the authenticated account menu. */
export function LanguageSelect() {
  const { language, t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" iconOnly="phone">
          <TranslateIcon aria-hidden="true" className="size-4" />
          <span className="sr-only">{t("language")}: </span>
          <span className="max-sm:sr-only">{language.toUpperCase()}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <LanguageMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
