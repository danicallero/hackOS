import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { FilterDefinition, FilterOption } from "@/components/common/filter-menu";
import type { MessageKey } from "@/lib/i18n";
import type { RsvpKind } from "@/lib/rsvp";
import { normalizeSearchText } from "@/lib/search-text";

export interface PersonGroup {
  id: number;
  name: string;
}

export interface Person {
  userId: number;
  name: string | null;
  surname: string | null;
  /** Absent in a company's own view, which does not tell its members apart. */
  kind?: RsvpKind;
  /** Publicly visible roles; `kind` stands in for whoever holds none (judges, internal teams). */
  roles: PersonGroup[];
  enterprises: PersonGroup[];
}

export const personName = (person: Pick<Person, "name" | "surname">) =>
  [person.name, person.surname].filter(Boolean).join(" ");

export const groupNames = (groups: readonly PersonGroup[]) =>
  groups.map((group) => group.name).join(", ");

const KIND_LABEL = {
  participant: "rsvpKindParticipant",
  mentor: "rsvpKindMentor",
  sponsor: "rsvpKindSponsor",
  staff: "rsvpKindStaff",
} as const satisfies Record<RsvpKind, MessageKey>;

export function roleOptions(
  { roles, kind }: Pick<Person, "roles" | "kind">,
  t: (key: MessageKey) => string,
): FilterOption[] {
  if (roles.length > 0 || !kind) return groupOptions(roles);
  return [{ value: `kind:${kind}`, label: t(KIND_LABEL[kind]) }];
}

export const optionNames = (options: readonly FilterOption[]) =>
  options.map((option) => option.label).join(", ");

export const groupOptions = (groups: readonly PersonGroup[]): FilterOption[] =>
  groups.map((group) => ({ value: String(group.id), label: group.name }));

/** A chosen value keeps its label, so it stays readable over data that lacks it. */
export type Choice = Pick<FilterOption, "value" | "label">;

/** One category people are filtered by: OR inside it, AND with the others. */
export interface Facet<T> {
  id: string;
  label: string;
  icon: PhosphorIcon;
  chosen: readonly Choice[];
  onChange: (chosen: Choice[]) => void;
  optionsOf: (person: T) => FilterOption[];
  /** Declared order; alphabetical without it. */
  order?: readonly string[];
}

export function applyFacets<T>(people: readonly T[], facets: readonly Facet<T>[]): T[] {
  return people.filter((person) =>
    facets.every(
      ({ chosen, optionsOf }) =>
        chosen.length === 0 ||
        optionsOf(person).some((option) => chosen.some(({ value }) => value === option.value)),
    ),
  );
}

/** How many people each of the facet's values matches under the other facets. */
export function facetCounts<T>(
  people: readonly T[],
  facets: readonly Facet<T>[],
  facet: Facet<T>,
): Map<string, number> {
  const others = facets.filter((other) => other.id !== facet.id);
  const counts = new Map<string, number>();
  for (const person of applyFacets(people, others))
    for (const { value } of facet.optionsOf(person))
      counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export function facetFilters<T>(
  people: readonly T[],
  facets: readonly Facet<T>[],
): FilterDefinition[] {
  return facets.map((facet) => {
    const options = new Map<string, FilterOption>(
      facet.chosen.map((choice) => [
        choice.value,
        { ...choice, label: choice.label || facet.label },
      ]),
    );
    for (const option of people.flatMap(facet.optionsOf)) options.set(option.value, option);
    const counts = facetCounts(people, facets, facet);
    const rank = ({ value }: FilterOption) => facet.order?.indexOf(value) ?? 0;
    return {
      id: facet.id,
      label: facet.label,
      icon: facet.icon,
      type: "multiple",
      value: facet.chosen.map(({ value }) => value),
      onChange: (values) =>
        facet.onChange(
          values.map((value) => ({ value, label: options.get(value)?.label ?? facet.label })),
        ),
      options: [...options.values()]
        .sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label))
        .map((option) => ({ ...option, count: counts.get(option.value) ?? 0 })),
    };
  });
}

export function searchPeople<T>(
  people: readonly T[],
  query: string,
  textOf: (person: T) => string,
): T[] {
  const needle = normalizeSearchText(query.trim());
  return needle
    ? people.filter((person) => normalizeSearchText(textOf(person)).includes(needle))
    : [...people];
}
