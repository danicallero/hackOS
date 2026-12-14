"use client";

// H13: which answers the review modal shows by default. The form carries a
// standard view for every reviewer; each reviewer can override it locally.
// "View all" and editing always reveal every answer.

import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import type { FormSection, TemplateField } from "@/lib/applications";
import { pickText, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

interface ReviewViewGroup {
  section: FormSection | null;
  fields: TemplateField[];
}

/** Hidden answer keys: the reviewer's own choice when set, else the form's standard view. */
export function useReviewView(applicationId: number, standardHidden: string[]) {
  const storageKey = `review-view:${applicationId}`;
  const [personal, setPersonal] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      setPersonal(raw ? (JSON.parse(raw) as string[]) : null);
    } catch {
      setPersonal(null);
    }
  }, [storageKey]);
  const hidden = useMemo(() => new Set(personal ?? standardHidden), [personal, standardHidden]);
  const setHidden = useCallback(
    (next: string[] | null) => {
      setPersonal(next);
      try {
        if (next) window.localStorage.setItem(storageKey, JSON.stringify(next));
        else window.localStorage.removeItem(storageKey);
      } catch {
        // storage unavailable: the choice just won't persist
      }
    },
    [storageKey],
  );
  return { hidden, customized: personal !== null, setHidden };
}

export function ReviewViewMenu({
  groups,
  hidden,
  customized,
  lang,
  disabled,
  onChange,
  onSaveStandard,
  savingStandard,
}: {
  groups: ReviewViewGroup[];
  hidden: Set<string>;
  customized: boolean;
  lang: Language;
  disabled?: boolean;
  /** Replaces this reviewer's hidden set; null returns to the standard view. */
  onChange: (next: string[] | null) => void;
  /** Present only for reviewers who may change the form's standard view. */
  onSaveStandard?: (hidden: string[]) => void;
  savingStandard?: boolean;
}) {
  const { t } = useLocale();
  const toggle = (key: string, show: boolean) => {
    const next = new Set(hidden);
    if (show) next.delete(key);
    else next.add(key);
    onChange([...next]);
  };
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        <SlidersHorizontalIcon aria-hidden="true" />
        {t("customizeReviewView")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-[60dvh] w-[min(18rem,var(--radix-dropdown-menu-content-available-width))] overflow-y-auto">
        {groups.map((group, index) => (
          <DropdownMenuGroup key={group.section?.key ?? `ungrouped-${index}`}>
            {group.section && (
              <DropdownMenuLabel>{pickText(group.section.title, lang)}</DropdownMenuLabel>
            )}
            {group.fields.map((field) => (
              <DropdownMenuCheckboxItem
                key={field.key}
                checked={!hidden.has(field.key)}
                onCheckedChange={(checked) => toggle(field.key, checked === true)}
                onSelect={(event) => event.preventDefault()}
              >
                {pickText(field.label, lang) || field.key}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
        ))}
        {(customized || onSaveStandard) && <DropdownMenuSeparator />}
        {customized && (
          <DropdownMenuItem onSelect={() => onChange(null)}>
            {t("resetReviewView")}
          </DropdownMenuItem>
        )}
        {onSaveStandard && (
          <DropdownMenuItem disabled={savingStandard} onSelect={() => onSaveStandard([...hidden])}>
            {t("saveStandardReviewView")}
          </DropdownMenuItem>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
