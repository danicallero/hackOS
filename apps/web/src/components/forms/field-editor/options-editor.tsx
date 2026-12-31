"use client";

import { LOCALES } from "@hackos/shared/application-form";
import type { I18nText } from "@hackos/shared/questions";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useId } from "react";
import { Disclosure } from "@/components/common/disclosure-button";
import { EmptyLine } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generatedFieldKey } from "@/lib/application-workflow";
import type { TemplateField } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import type { Language } from "@/lib/types";

type Option = NonNullable<TemplateField["options"]>[number];

export function OptionsEditor({
  options,
  primaryLocale,
  onChange,
  disabled,
  newOption = () => ({ value: "", label: { ...EMPTY_I18N } }),
  valueFollowsLabel = true,
}: {
  options: Option[];
  primaryLocale: Language;
  onChange: (options: Option[]) => void;
  disabled?: boolean;
  newOption?: () => Option;
  /** Off where saved answers point at the value, so renaming an option must not orphan them. */
  valueFollowsLabel?: boolean;
}) {
  const { t } = useLocale();
  const uid = useId();
  const update = (i: number, patch: Partial<{ value: string; label: I18nText }>) =>
    onChange(options.map((o, idx) => (idx === i ? { ...o, ...patch } : o)));
  const remove = (i: number) => onChange(options.filter((_, idx) => idx !== i));
  const updateLabel = (i: number, locale: Language, value: string) => {
    const opt = options[i];
    const followsGeneratedValue =
      valueFollowsLabel &&
      (!opt.value || opt.value === generatedFieldKey(opt.label[primaryLocale]));
    update(i, {
      label: { ...opt.label, [locale]: value },
      ...(locale === primaryLocale && followsGeneratedValue
        ? { value: generatedFieldKey(value) }
        : {}),
    });
  };

  return (
    <div className="space-y-2">
      <p className="type-label">{t("optionsFieldLabel")}</p>
      {options.length === 0 && (
        <EmptyLine className="py-3">{t("addAtLeastOneOptionDesc")}</EmptyLine>
      )}
      {options.map((opt, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: options are positional
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={`${t("optionApplicantLabel")} ${i + 1}`}
            value={opt.label[primaryLocale]}
            disabled={disabled}
            onChange={(e) => updateLabel(i, primaryLocale, e.target.value)}
          />
          <IconButton
            type="button"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive shrink-0"
            disabled={disabled}
            onClick={() => remove(i)}
            label={t("removeOptionAria", { index: i + 1 })}
          >
            <TrashIcon aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        onClick={() => onChange([...options, newOption()])}
        flush="start"
        className="text-muted-foreground"
      >
        <PlusIcon aria-hidden="true" className="size-4" />
        {t("addOption")}
      </Button>
      {options.length > 0 && (
        <Disclosure label={t("optionTranslationsAndValues")}>
          <div className="divide-border divide-y">
            {options.map((opt, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: options are positional
              <fieldset key={i} className="grid gap-3 py-3 @lg:grid-cols-3">
                <legend className="sr-only">{opt.label[primaryLocale] || opt.value}</legend>
                {LOCALES.filter((locale) => locale !== primaryLocale).map((locale) => (
                  <div key={locale} className="space-y-(--space-related)">
                    <Label htmlFor={`option-${uid}-${i}-${locale}`}>
                      {opt.label[primaryLocale] || i + 1} ({locale.toUpperCase()})
                    </Label>
                    <Input
                      id={`option-${uid}-${i}-${locale}`}
                      value={opt.label[locale]}
                      disabled={disabled}
                      onChange={(e) => updateLabel(i, locale, e.target.value)}
                    />
                  </div>
                ))}
                <div className="space-y-(--space-related)">
                  <Label htmlFor={`option-value-${uid}-${i}`} required>
                    {t("valueLabel")}
                  </Label>
                  <Input
                    id={`option-value-${uid}-${i}`}
                    aria-required
                    value={opt.value}
                    disabled={disabled}
                    onChange={(e) => update(i, { value: e.target.value })}
                  />
                </div>
              </fieldset>
            ))}
          </div>
        </Disclosure>
      )}
    </div>
  );
}
