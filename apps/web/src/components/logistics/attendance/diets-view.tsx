"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { cn } from "@/lib/utils";
import { PagedPeople, TABLE_FRAME } from "./paged-people";
import { groupNames, optionNames, type Person, personName, roleOptions } from "./people";

type Label = Record<string, string>;

export interface DietEntry extends Person {
  intolerances: { id: number; label: Label }[];
  notes: string | null;
}

export interface Diets {
  withNotes: number;
  /** The whole catalog, most declared first, including entries nobody declared (n = 0). */
  byIntolerance: { id: number; label: Label; n: number }[];
  entries: DietEntry[];
}

/** Filter value of the people who wrote free-text notes, beside the catalog ids. */
export const WITH_NOTES = "notes";

/** Totals come from the first page; later pages only add entries. */
async function loadDiets(signal: AbortSignal): Promise<Diets> {
  let first: Diets | null = null;
  const entries = await loadAllPages(async (page) => {
    const res = await api.get<Diets & { total: number }>("/api/logistics/dietary", {
      signal,
      query: page,
    });
    first ??= res;
    return { items: res.entries, total: res.total };
  });
  if (!first) throw new Error("Dietary overview returned no page");
  return { ...(first as Diets), entries };
}

export const useDiets = (enabled: boolean) =>
  useServerResource(["logistics", "dietary"], loadDiets, { enabled });

export const dietLabel = (label: Label, language: string) =>
  label[language] ?? label.en ?? label.es ?? Object.values(label)[0] ?? "";

const dietNames = (entry: DietEntry, language: string) =>
  entry.intolerances.map((item) => dietLabel(item.label, language)).join(", ");

/**
 * How many people follow each diet, each tile filtering the list below. Which
 * tiles there are depends on the whole data, so filtering never moves them.
 */
export function DietTiles({
  diets,
  counts,
  selected,
  onToggle,
}: {
  diets: Diets;
  /** People per filter value under the other filters. */
  counts: ReadonlyMap<string, number>;
  selected: readonly string[];
  onToggle: (value: string, label: string) => void;
}) {
  const { t, language } = useLocale();
  const named = diets.byIntolerance.map(({ id, label, n }) => ({
    value: String(id),
    label: dietLabel(label, language),
    n,
  }));
  const tiles = [
    ...named,
    { value: WITH_NOTES, label: t("dietaryWithNotes"), n: diets.withNotes },
  ].filter((tile) => tile.n > 0);
  const nobody = named.filter((diet) => diet.n === 0).map((diet) => diet.label);
  const max = Math.max(1, ...tiles.map((tile) => tile.n));

  return (
    <section aria-label={t("dietaryFilter")} className="@container space-y-2">
      <ul className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-5">
        {tiles.map(({ value, label }) => {
          const n = counts.get(value) ?? 0;
          const pressed = selected.includes(value);
          return (
            <li key={value}>
              <button
                type="button"
                aria-pressed={pressed}
                disabled={n === 0 && !pressed}
                onClick={() => onToggle(value, label)}
                className={cn(
                  "button-interaction flex h-full w-full flex-col justify-between gap-2 rounded-lg border px-3 py-2 text-left @lg:p-3",
                  "enabled:hover:bg-muted/50 disabled:text-muted-foreground",
                  pressed && "border-primary bg-muted enabled:hover:bg-muted",
                )}
              >
                <span className="flex items-baseline justify-between gap-2 @lg:flex-col @lg:justify-start">
                  <span className="flex min-w-0 items-center gap-1.5 text-sm">
                    <span className="min-w-0 wrap-anywhere">{label}</span>
                    {pressed && (
                      <CheckIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
                    )}
                  </span>
                  <span className="font-semibold text-lg tabular-nums @lg:text-2xl">{n}</span>
                </span>
                <span
                  aria-hidden="true"
                  className="block h-1.5 overflow-hidden rounded-full bg-foreground/10"
                >
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${(n / max) * 100}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {nobody.length > 0 && (
        <p className="text-muted-foreground text-sm">
          {t("dietaryNobody", { diets: nobody.join(", ") })}
        </p>
      )}
    </section>
  );
}

/** Who has each restriction, in the geometry of the room configuration table. */
export function DietsTable({ people }: { people: DietEntry[] }) {
  const { t, language } = useLocale();
  return (
    <PagedPeople people={people}>
      {(page) => (
        <div className="@container">
          <div className={cn("@max-2xl:rounded-none @max-2xl:border-0", TABLE_FRAME)}>
            <Table className="table-fixed">
              <TableCaption className="sr-only">{t("rsvpTabDietary")}</TableCaption>
              <TableHeader className="bg-muted @max-2xl:sr-only">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[25%] pl-4">{t("columnPerson")}</TableHead>
                  <TableHead className="w-[14%]">{t("colRole")}</TableHead>
                  <TableHead className="w-[16%]">{t("colEnterprise")}</TableHead>
                  <TableHead className="w-[20%]">{t("dietaryFilter")}</TableHead>
                  <TableHead className="pr-4">{t("notesLabel")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.map((entry) => (
                  <DietRow key={entry.userId} entry={entry} diets={dietNames(entry, language)} />
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </PagedPeople>
  );
}

const Blank = () => <span className="text-muted-foreground">—</span>;

const WIDE_CELL = "py-2.5 whitespace-normal wrap-anywhere @max-2xl:hidden";

function DietRow({ entry, diets }: { entry: DietEntry; diets: string }) {
  const { t } = useLocale();
  const name = personName(entry);
  const roles = optionNames(roleOptions(entry, t));
  const companies = groupNames(entry.enterprises);
  return (
    <TableRow>
      <TableCell colSpan={5} className="space-y-1 px-1 py-2.5 whitespace-normal @2xl:hidden">
        <span className="block font-semibold wrap-anywhere">{name}</span>
        {diets && <span className="block wrap-anywhere">{diets}</span>}
        {entry.notes && (
          <span className="block whitespace-pre-line wrap-anywhere">{entry.notes}</span>
        )}
        {(roles || companies) && (
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground text-xs">
            {roles}
            {companies && (
              <span className="inline-flex min-w-0 items-center gap-1 wrap-anywhere">
                <BuildingsIcon className="size-3.5 shrink-0" aria-label={t("colEnterprise")} />
                {companies}
              </span>
            )}
          </span>
        )}
      </TableCell>
      <TableCell className={cn(WIDE_CELL, "pl-4 font-medium")}>
        <span className="flex items-center gap-2">
          <UserAvatar
            decorative
            name={name}
            userId={entry.userId}
            image={null}
            className="size-7"
          />
          <span className="min-w-0">{name}</span>
        </span>
      </TableCell>
      <TableCell className={cn(WIDE_CELL, "text-muted-foreground")}>{roles || <Blank />}</TableCell>
      <TableCell className={cn(WIDE_CELL, "text-muted-foreground")}>
        {companies || <Blank />}
      </TableCell>
      <TableCell className={WIDE_CELL}>{diets || <Blank />}</TableCell>
      <TableCell className={cn(WIDE_CELL, "whitespace-pre-line pr-4")}>
        {entry.notes ?? <Blank />}
      </TableCell>
    </TableRow>
  );
}
