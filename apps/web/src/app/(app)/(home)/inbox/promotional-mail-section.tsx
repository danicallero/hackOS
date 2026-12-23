"use client";

import { useId } from "react";
import { PageSection, ROW_CLASS } from "@/components/common/page-section";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** H51, #1420: turning this on is the consent itself, so it says what it covers and what it does not. */
export function PromotionalMailSection({
  enabled,
  disabled,
  onChange,
}: {
  enabled: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <PageSection prominent title={t("promotionalMail")}>
      <div className={cn("flex items-center justify-between gap-4", ROW_CLASS.regular)}>
        <div className="min-w-0 space-y-1">
          <Label htmlFor={id} className="leading-snug">
            {t("promotionalMailLabel")}
          </Label>
          <p id={`${id}-hint`} className="text-muted-foreground text-pretty text-sm">
            {t("promotionalMailHint")}
          </p>
        </div>
        <Switch
          id={id}
          checked={enabled}
          disabled={disabled}
          onCheckedChange={onChange}
          aria-describedby={`${id}-hint`}
        />
      </div>
    </PageSection>
  );
}
