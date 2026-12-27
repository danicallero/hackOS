/** The row of a filter that takes the others off. It filters nothing, so it is not an option. */
export const FILTER_ALL = "all";

interface Row {
  id: string;
  selected: boolean;
}

/**
 * What a filter draws (H55): a menu for two options or more, the option itself for one press when
 * it is the only one, and nothing when there is none.
 */
export function filterShape<T extends Row>({
  active,
  items,
}: {
  active: boolean;
  items: T[];
}): T | "menu" | "none" {
  const options = items.filter((item) => item.id !== FILTER_ALL);
  const [only] = options;
  if (options.length === 1 && only.selected === active) return only;
  // A filter that stays on after its option has gone can still be taken off.
  return options.length > 0 || active ? "menu" : "none";
}

export const FILTER_SYMBOL = "line.3.horizontal.decrease";

/** The symbol alone does not say what the one option is. */
export const singleFilterLabel = (
  filter: { accessibilityLabel: string },
  option: { label: string },
) => `${filter.accessibilityLabel}, ${option.label}`;
