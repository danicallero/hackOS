"use client";

import type { PastYear } from "@hackos/shared/judging-guess";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useMemo, useState } from "react";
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
import { PlanNumber } from "./plan-number";
import { shortNumber } from "./plan-text";
import {
  challengesColumn,
  type FileTotals,
  type ProjectsTable,
  readProjectsTable,
  totalsOf,
  yearOfFile,
} from "./projects-file";
import type { KnownYear } from "./use-past-years";

const NONE = "none";

/** What the file cannot say: which challenges were judged with every project. */
function GeneralChallenge({
  totals,
  general,
  joined,
  onGeneral,
  onJoined,
}: {
  totals: FileTotals;
  general: number | null;
  joined: ReadonlySet<number>;
  onGeneral: (general: number | null) => void;
  onJoined: (joined: ReadonlySet<number>) => void;
}) {
  const { t } = useLocale();
  const field = useId();
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${field}-general`}>{t("judgingPlanGeneral")}</Label>
        <Select
          value={general === null ? NONE : String(general)}
          onValueChange={(value) => onGeneral(value === NONE ? null : Number(value))}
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
                    onJoined(next);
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
    </>
  );
}

function ConfirmYear({
  table,
  onCancel,
  onAdd,
}: {
  table: ProjectsTable;
  onCancel: () => void;
  onAdd: (year: PastYear) => void;
}) {
  const { t, language } = useLocale();
  const columnField = useId();
  const found = challengesColumn(table);
  const [column, setColumn] = useState(found);
  const [typedYear, setTypedYear] = useState<number | null>(null);
  const [general, setGeneral] = useState<number | null>(0);
  const [joined, setJoined] = useState<ReadonlySet<number>>(new Set());
  const totals = useMemo(() => (column === null ? null : totalsOf(table, column)), [table, column]);
  const year = typedYear ?? totals?.year ?? new Date().getFullYear() - 1;
  const people = totals?.peoplePerTeam ?? null;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("judgingPlanAddYear")}
      description={
        !totals
          ? t("judgingPlanColumnHelp")
          : people === null
            ? t("judgingPlanFileProjects", { count: totals.entries.length })
            : t("judgingPlanFileFound", {
                count: totals.entries.length,
                people: shortNumber(people, language),
              })
      }
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button
            disabled={!totals || totals.entries.length === 0}
            onClick={() => {
              if (!totals) return;
              const together = new Set(general === null ? [] : [general, ...joined]);
              onAdd(yearOfFile(totals, year, together));
            }}
          >
            {t("judgingPlanAddYear")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {found === null && (
          <div className="space-y-2">
            <Label htmlFor={columnField}>{t("judgingPlanColumn")}</Label>
            <Select
              value={column === null ? "" : String(column)}
              onValueChange={(value) => {
                setColumn(Number(value));
                setGeneral(0);
                setJoined(new Set());
              }}
            >
              <SelectTrigger id={columnField} className="w-full">
                <SelectValue placeholder={t("judgingPlanColumnChoose")} />
              </SelectTrigger>
              <SelectContent>
                {table.header.map((title, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two columns may share a title, and they never move.
                  <SelectItem key={at} value={String(at)}>
                    {title.trim() || t("judgingPlanColumnNumber", { number: at + 1 })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {totals && (
          <>
            <PlanNumber
              label={t("judgingPlanYear")}
              value={year}
              min={2000}
              max={2100}
              onChange={setTypedYear}
            />
            <GeneralChallenge
              totals={totals}
              general={general}
              joined={joined}
              onGeneral={setGeneral}
              onJoined={setJoined}
            />
          </>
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
  const [table, setTable] = useState<ProjectsTable | null>(null);

  async function read(file: File) {
    try {
      const found = readProjectsTable(await file.text());
      if (found) setTable(found);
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
          {t("judgingPlanChooseFile")}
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
      {table && (
        <ConfirmYear
          table={table}
          onCancel={() => setTable(null)}
          onAdd={(year) => {
            onAdd(year);
            setTable(null);
          }}
        />
      )}
    </div>
  );
}
