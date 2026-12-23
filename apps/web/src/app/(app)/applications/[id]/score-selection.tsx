"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLocale } from "@/lib/i18n";
import type { ScoreComparison } from "./response-filters";

/** H13, H14: matches span the whole filtered set, not the loaded page. */
export function ScoreSelection({
  findMatches,
  onSelect,
  disabled,
}: {
  findMatches: (comparison: ScoreComparison, threshold: number) => Promise<number[]>;
  onSelect: (ids: Set<string>) => void;
  disabled: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [comparison, setComparison] = useState<ScoreComparison>("gt");
  const [threshold, setThreshold] = useState("");
  const [attempted, setAttempted] = useState(false);
  const valid = threshold.trim() !== "" && Number.isFinite(Number(threshold));
  const missing = attempted && !valid;
  const debouncedThreshold = useDebouncedValue(threshold, 300);
  const [found, setFound] = useState<{ key: string; ids: number[] } | null>(null);
  const key = `${comparison}:${debouncedThreshold}`;
  const settled = valid && threshold === debouncedThreshold && found?.key === key;
  const matches = settled && found ? found.ids : [];
  useEffect(() => {
    if (!open || debouncedThreshold.trim() === "" || !Number.isFinite(Number(debouncedThreshold))) {
      return;
    }
    let active = true;
    findMatches(comparison, Number(debouncedThreshold)).then(
      (ids) => {
        if (active) setFound({ key: `${comparison}:${debouncedThreshold}`, ids });
      },
      () => {
        if (active) setFound(null);
      },
    );
    return () => {
      active = false;
    };
  }, [open, comparison, debouncedThreshold, findMatches]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton variant="ghost" label={t("selectByScore")} disabled={disabled}>
          <CaretDownIcon aria-hidden="true" className="size-3.5" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t("selectByScore")}>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setAttempted(true);
            if (!valid) document.getElementById(`${id}-threshold`)?.focus();
            if (!settled || disabled) return;
            onSelect(new Set(matches.map(String)));
            setOpen(false);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${id}-comparison`} required>
              {t("averageScore")}
            </Label>
            <Select
              value={comparison}
              onValueChange={(value) => setComparison(value as ScoreComparison)}
            >
              <SelectTrigger id={`${id}-comparison`} aria-required className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gt">{t("scoreGreaterThan")}</SelectItem>
                <SelectItem value="lt">{t("scoreLessThan")}</SelectItem>
                <SelectItem value="eq">{t("scoreEqualTo")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-threshold`} required>
              {t("scoreColumn")}
            </Label>
            <Input
              id={`${id}-threshold`}
              aria-required
              type="number"
              step="any"
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
              aria-invalid={missing}
              aria-describedby={missing ? `${id}-threshold-error` : undefined}
            />
            {missing && (
              <FieldError id={`${id}-threshold-error`}>{t("fieldMustBeNumber")}</FieldError>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("scoreSelectionScope")}</p>
          <Button type="submit" className="w-full" disabled={disabled || (valid && !settled)}>
            {t("selectScoreMatches", { count: matches.length })}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
