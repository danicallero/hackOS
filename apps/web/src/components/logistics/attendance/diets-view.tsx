"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { type Column, DataTable } from "@/components/common/data-table";
import { Meter } from "@/components/common/meter";
import { MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { PersonCell } from "@/components/common/person-cell";
import { PlainButton } from "@/components/common/plain-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { memberName } from "@/components/logistics/rsvp-matrix";
import { chosenCard } from "@/components/ui/field-styles";
import { surfaceVariants } from "@/components/ui/surface";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { useCan } from "@/lib/session";
import { cn } from "@/lib/utils";
import { groupNames, optionNames, type Person, roleOptions } from "./people";

type Label = Record<string, string>;

export interface DietEntry extends Person {
  intolerances: { id: number; label: Label }[];
  notes: string | null;
}

export interface Diets {
  withNotes: number;
  byIntolerance: { id: number; label: Label; n: number }[];
  entries: DietEntry[];
}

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

/** The tiles depend on the whole data, so filtering never moves them. */
export function DietTiles({
  diets,
  counts,
  selected,
  onToggle,
}: {
  diets: Diets;
  /** Counted under the other filters. */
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
              <PlainButton
                type="button"
                aria-pressed={pressed}
                disabled={n === 0 && !pressed}
                onClick={() => onToggle(value, label)}
                className={cn(
                  surfaceVariants({ padding: "none" }),
                  "button-interaction flex h-full w-full flex-col justify-between gap-2 px-(--inset-compact) py-2 text-left @lg:p-(--inset-compact)",
                  "enabled:hover:bg-row-hover disabled:text-muted-foreground",
                  pressed && chosenCard,
                )}
              >
                <span className="flex items-baseline justify-between gap-2 @lg:flex-col @lg:justify-start">
                  <span className="flex min-w-0 items-center gap-(--space-related) text-sm">
                    <span className="min-w-0 wrap-anywhere">{label}</span>
                    {pressed && (
                      <CheckIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
                    )}
                  </span>
                  <span className="type-figure text-base @lg:text-2xl">{n}</span>
                </span>
                <Meter share={n / max} />
              </PlainButton>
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

const WRAP = "whitespace-normal wrap-anywhere";

export function DietsTable({ people }: { people: DietEntry[] }) {
  const { t, language } = useLocale();
  const canReadUsers = useCan(CAPABILITIES.USERS_READ);
  const profileHref = (entry: DietEntry) => `/users/${entry.userId}`;
  const enlarge = canReadUsers ? "nested" : "control";
  const rolesOf = (entry: DietEntry) => optionNames(roleOptions(entry, t));
  const columns: Column<DietEntry>[] = [
    {
      id: "person",
      header: t("columnPerson"),
      width: "w-[25%]",
      headerClassName: "pl-4",
      className: `${WRAP} pl-4 type-row-title`,
      cell: (entry) => (
        <PersonCell
          size="sm"
          wrap
          userId={entry.userId}
          name={memberName(entry)}
          image={entry.photoUrl}
          enlarge={enlarge}
        />
      ),
    },
    {
      id: "role",
      header: t("colRole"),
      width: "w-[14%]",
      className: `${WRAP} text-muted-foreground`,
      cell: (entry) => rolesOf(entry) || null,
    },
    {
      id: "company",
      header: t("colEnterprise"),
      width: "w-[16%]",
      className: `${WRAP} text-muted-foreground`,
      cell: (entry) => groupNames(entry.enterprises) || null,
    },
    {
      id: "diet",
      header: t("dietaryFilter"),
      width: "w-[20%]",
      className: WRAP,
      cell: (entry) => dietNames(entry, language) || null,
    },
    {
      id: "notes",
      header: t("notesLabel"),
      className: "whitespace-pre-line wrap-anywhere pr-4",
      cell: (entry) => entry.notes ?? null,
    },
  ];
  return (
    <DataTable
      label={t("dietaryRestrictions")}
      grid="diet"
      columns={columns}
      data={people}
      empty={{ title: t("dietaryNone"), art: "contacts" }}
      getRowId={(entry) => String(entry.userId)}
      pageSize={50}
      getRowHref={canReadUsers ? profileHref : undefined}
      renderMobileRow={(entry) => {
        const roles = rolesOf(entry);
        const companies = groupNames(entry.enterprises);
        const facts = (
          <>
            {entry.intolerances.length > 0 && (
              <span className="w-full text-foreground text-sm">{dietNames(entry, language)}</span>
            )}
            {entry.notes && (
              <span className="w-full whitespace-pre-line text-foreground text-sm">
                {entry.notes}
              </span>
            )}
            {roles}
            {companies && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <BuildingsIcon className="size-3.5 shrink-0" aria-label={t("colEnterprise")} />
                {companies}
              </span>
            )}
          </>
        );
        const leading = (
          <UserAvatar
            decorative
            name={memberName(entry)}
            userId={entry.userId}
            image={entry.photoUrl}
            className="size-7"
            enlarge={enlarge}
          />
        );
        return canReadUsers ? (
          <MobileLinkRow title={memberName(entry)} leading={leading} href={profileHref(entry)}>
            {facts}
          </MobileLinkRow>
        ) : (
          <MobileRow name={memberName(entry)} title={memberName(entry)} leading={leading}>
            {facts}
          </MobileRow>
        );
      }}
    />
  );
}
