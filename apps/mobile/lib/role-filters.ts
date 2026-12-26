import type { ScannerPerson } from "@/lib/scanner-types";

/**
 * H8: role names are free text an admin edits, so the options come from the roles people on the
 * synced roster hold. `GET /api/roles` would also offer roles that match nobody.
 */
export type RoleFilterValue = string | null;

export type RoleFilterIcon =
  | "person"
  | "person.2"
  | "person.crop.circle.badge.checkmark"
  | "checkmark.seal"
  | "briefcase"
  | "list.clipboard"
  | "terminal"
  | "graduationcap";

export interface RoleFilterOption {
  /** Never null — a person with no visible role never gets its own filter row. */
  value: string;
  label: string;
  icon: RoleFilterIcon;
}

/** Icons for the default-seeded role names; custom names get the generic one. */
const KNOWN_ROLE_ICONS: Partial<Record<string, RoleFilterIcon>> = {
  sponsor: "briefcase",
  organizer: "list.clipboard",
  mentor: "graduationcap",
  participant: "terminal",
  hacker: "terminal",
};

export function iconForRole(role: string | null): RoleFilterIcon {
  if (role == null) return "person";
  return KNOWN_ROLE_ICONS[role.toLocaleLowerCase()] ?? "checkmark.seal";
}

/**
 * Display text for a `ScannerPerson.role` value (H8 — badge_category
 * retired): a real role name is shown as-is, untranslated; null (no visible
 * role) falls back to the translated "Unassigned" label.
 */
export { roleDisplayName } from "@hackos/shared/display-labels";

export const ROLE_FILTER_ALL_ICON: "person.2" = "person.2";

/**
 * Builds the filter option list from whichever roles are present on the
 * given roster right now — one row per distinct `role` value, alphabetized.
 * A null (unassigned) role never gets its own filter row (nobody
 * deliberately filters for "nobody's set them up yet"), same as before
 * badge_category retirement.
 */
export function roleFilterOptionsFromRoster(
  people: ReadonlyArray<Pick<ScannerPerson, "role">>,
  roleLabel: (role: RoleFilterValue) => string,
): RoleFilterOption[] {
  const seen = new Set<string>();
  const options: RoleFilterOption[] = [];
  for (const person of people) {
    if (person.role == null || seen.has(person.role)) continue;
    seen.add(person.role);
    options.push({
      value: person.role,
      label: roleLabel(person.role),
      icon: iconForRole(person.role),
    });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}
