"use client";

import type { PastYear } from "@hackos/shared/judging-guess";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Hint } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocale } from "@/lib/i18n";
import { showErrorToast } from "@/lib/toast";
import { type DevpostTotals, readDevpostFile, yearOfFile } from "./devpost-file";
import { PlanNumber } from "./plan-number";
import { shortNumber } from "./plan-text";
import type { KnownYear } from "./use-past-years";

const NONE = "none";

/** What the file cannot say: its year, and which prizes were judged with every project. */
function ConfirmYear({
  totals,
  onCancel,
  onAdd,
}: {
  totals: DevpostTotals;
  onCancel: () => void;
  onAdd: (year: PastYear) => void;
}) {
  const { t, language } = useLocale();
  const field = useId();
  const [year, setYear] = useState(totals.year ?? new Date().getFullYear() - 1);
  const [general, setGeneral] = useState<number | null>(totals.prizes.length > 0 ? 0 : null);
  const [joined, setJoined] = useState<ReadonlySet<number>>(new Set());
  const together = new Set([...joined, ...(general === null ? [] : [general])]);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("judgingPlanAddYear")}
      description={
        totals.peoplePerTeam === null
          ? t("judgingPlanFileProjects", { count: totals.entries.length })
          : t("judgingPlanFileFound", {
              count: totals.entries.length,
              people: shortNumber(totals.peoplePerTeam, language),
            })
      }
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button onClick={() => onAdd(yearOfFile(totals, year, together))}>
            {t("judgingPlanAddYear")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <PlanNumber
          label={t("judgingPlanYear")}
          value={year}
          min={2000}
          max={2100}
          onChange={setYear}
        />
        <div className="space-y-2">
          <Label htmlFor={`${field}-general`}>{t("judgingPlanGeneral")}</Label>
          <Select
            value={general === null ? NONE : String(general)}
            onValueChange={(value) => setGeneral(value === NONE ? null : Number(value))}
          >
            <SelectTrigger
              id={`${field}-general`}
              className="w-full"
              aria-describedby={`${field}-hint`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {totals.prizes.map(({ name }, at) => (
                <SelectItem key={name} value={String(at)}>
                  {name}
                </SelectItem>
              ))}
              <SelectItem value={NONE}>{t("judgingPlanNoGeneral")}</SelectItem>
            </SelectContent>
          </Select>
          <Hint id={`${field}-hint`}>{t("judgingPlanGeneralHint")}</Hint>
        </div>
        {general !== null && totals.prizes.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="type-label">{t("judgingPlanJoined")}</legend>
            {totals.prizes.map(({ name }, at) =>
              at === general ? null : (
                <div key={name} className="flex items-center gap-2">
                  <Checkbox
                    id={`${field}-${at}`}
                    checked={joined.has(at)}
                    onCheckedChange={(checked) => {
                      const next = new Set(joined);
                      if (checked === true) next.add(at);
                      else next.delete(at);
                      setJoined(next);
                    }}
                  />
                  <Label htmlFor={`${field}-${at}`} className="font-normal">
                    {name}
                  </Label>
                </div>
              ),
            )}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

/** The years the guess comes from. Files are read here and never leave the browser. */
export function PastYears({
  years,
  onAdd,
  onRemove,
}: {
  years: KnownYear[];
  onAdd: (year: PastYear) => void;
  onRemove: (year: number) => void;
}) {
  const { t } = useLocale();
  const [totals, setTotals] = useState<DevpostTotals | null>(null);

  async function read(file: File) {
    try {
      const found = readDevpostFile(await file.text());
      if (found) setTotals(found);
      else showErrorToast(null, t("judgingPlanFileUnknown"));
    } catch (err) {
      showErrorToast(err, t("judgingPlanFileUnknown"));
    }
  }

  return (
    <div className="max-w-prose space-y-2">
      <p className="type-label">{t("judgingPlanYears")}</p>
      {years.length > 0 && (
        <ul>
          {years.map(({ past, edition }) => (
            <li key={past.year} className="flex min-h-control items-center gap-2 border-b text-sm">
              <span className="min-w-0 flex-1 wrap-anywhere">
                {t("judgingPlanYearLine", {
                  year: past.year,
                  source: edition ?? t("judgingPlanFromFile"),
                  count: past.projects,
                })}
              </span>
              {edition === null && (
                <IconButton
                  variant="ghost"
                  label={t("judgingPlanRemoveYear", { year: past.year })}
                  onClick={() => onRemove(past.year)}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button asChild variant="outline">
        <label>
          {t("judgingPlanAddDevpost")}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void read(file);
            }}
          />
        </label>
      </Button>
      <Hint>{t("judgingPlanFilePrivate")}</Hint>
      {totals && (
        <ConfirmYear
          totals={totals}
          onCancel={() => setTotals(null)}
          onAdd={(year) => {
            onAdd(year);
            setTotals(null);
          }}
        />
      )}
    </div>
  );
}
