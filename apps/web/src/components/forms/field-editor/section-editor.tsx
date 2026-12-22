"use client";

import { useId } from "react";
import { BuilderRowMenu } from "@/components/common/builder-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LOCALES } from "@/lib/application-form";
import { generatedFieldKey } from "@/lib/application-workflow";
import type { FormSection } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Reads as the section's heading until it is used. */
const QUIET_INPUT = "border-transparent bg-transparent px-2 shadow-none";

/** H11 */
export function SectionEditor({
  section,
  index,
  count,
  primaryLocale,
  existingKeys,
  dragHandle,
  onChange,
  onMove,
  onRemove,
}: {
  section: FormSection;
  index: number;
  count: number;
  primaryLocale: Language;
  existingKeys: string[];
  dragHandle?: React.ReactNode;
  onChange: (patch: Partial<FormSection>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const uid = useId();
  const setTitle = (loc: (typeof LOCALES)[number], val: string) => {
    const followsGeneratedKey =
      /^section_\d+$/.test(section.key) ||
      section.key === generatedFieldKey(section.title[primaryLocale], existingKeys);
    onChange({
      title: { ...section.title, [loc]: val },
      ...(loc === primaryLocale && followsGeneratedKey
        ? { key: generatedFieldKey(val, existingKeys) }
        : {}),
    });
  };
  const setDescription = (loc: (typeof LOCALES)[number], val: string) =>
    onChange({ description: { ...(section.description ?? EMPTY_I18N), [loc]: val } });

  return (
    <div className="flex items-start gap-1 px-3 pb-3">
      {dragHandle}
      <div className="-ml-2 min-w-0 flex-1">
        <Input
          aria-label={t("sectionTitleLabel")}
          placeholder={t("sectionTitleLabel")}
          value={section.title[primaryLocale]}
          onChange={(e) => setTitle(primaryLocale, e.target.value)}
          className={cn(QUIET_INPUT, "text-base font-semibold text-foreground md:text-base")}
        />
        <Input
          aria-label={t("sectionDescriptionLabel")}
          placeholder={`${t("sectionDescriptionLabel")}${t("optionalSuffix")}`}
          value={section.description?.[primaryLocale] ?? ""}
          onChange={(e) => setDescription(primaryLocale, e.target.value)}
          className={cn(QUIET_INPUT, "text-muted-foreground")}
        />

        <details className="px-2 pt-1">
          <summary className="text-muted-foreground cursor-pointer text-xs">
            {t("translationsAndSettings")}
          </summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {LOCALES.filter((loc) => loc !== primaryLocale).map((loc) => (
                <div key={loc} className="space-y-(--space-related)">
                  <Label htmlFor={`section-${uid}-${loc}`}>
                    {t("sectionTitleLabel")} ({loc.toUpperCase()})
                  </Label>
                  <Input
                    id={`section-${uid}-${loc}`}
                    value={section.title[loc]}
                    onChange={(e) => setTitle(loc, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {LOCALES.filter((loc) => loc !== primaryLocale).map((loc) => (
                <div key={loc} className="space-y-(--space-related)">
                  <Label htmlFor={`section-desc-${uid}-${loc}`}>
                    {t("sectionDescriptionLabel")} ({loc.toUpperCase()})
                  </Label>
                  <Input
                    id={`section-desc-${uid}-${loc}`}
                    value={section.description?.[loc] ?? ""}
                    onChange={(e) => setDescription(loc, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <div className="space-y-(--space-related)">
              <Label htmlFor={`section-key-${uid}`}>{t("fieldKeyLabel")}</Label>
              <Input
                id={`section-key-${uid}`}
                value={section.key}
                onChange={(e) => onChange({ key: e.target.value })}
              />
            </div>
          </div>
        </details>
      </div>
      <BuilderRowMenu
        name={section.title[primaryLocale] || section.key}
        index={index}
        count={count}
        onMove={onMove}
        onRemove={onRemove}
        removeLabel={t("removeSection")}
      />
    </div>
  );
}
