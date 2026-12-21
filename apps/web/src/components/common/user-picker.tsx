"use client";

// Generic type-ahead user combobox: type a name/email, pick from a dropdown.
// Mirrors UniversityPicker's pattern (Command + Popover) but is backend-agnostic
// — callers supply the search function so this works against /api/users,
// /api/projects/member-candidates, or any other user-search endpoint.

import { useEffect, useRef, useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useLocale } from "@/lib/i18n";

export interface UserOption {
  id: number;
  email: string;
  name: string | null;
  surname: string | null;
}

export function userOptionLabel(user: UserOption): string {
  const name = [user.name, user.surname].filter(Boolean).join(" ").trim();
  return name ? `${name} · ${user.email}` : user.email;
}

export function UserPicker({
  value,
  onChange,
  onBlur,
  search,
  disabled,
  className,
  placeholder,
  minQueryLength = 0,
  onResults,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  /** Selected user id as a string, or "" when unset. */
  value: string;
  onChange: (value: string, user: UserOption | null) => void;
  onBlur?: () => void;
  /** Resolves the dropdown options for a (possibly empty) query. */
  search: (query: string) => Promise<UserOption[]>;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  /** Query length below which `search` isn't called at all. */
  minQueryLength?: number;
  /** Called with each current (non-stale) result set; callers own any preselection. */
  onResults?: (query: string, users: UserOption[]) => void;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<UserOption | null>(null);

  // `useDebouncedSearch` reads the latest `search` through a ref, so a
  // caller's fresh closure each render never restarts the debounce.
  const {
    result,
    loading,
    error: searchError,
  } = useDebouncedSearch(query, async (q) => ({ query: q, users: await search(q) }), {
    enabled: open,
    minLength: minQueryLength,
  });
  const options = result?.users ?? [];
  const onResultsRef = useRef(onResults);
  useEffect(() => {
    onResultsRef.current = onResults;
  });
  useEffect(() => {
    if (result) onResultsRef.current?.(result.query, result.users);
  }, [result]);

  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    // A caller may set the value from the current options (e.g. a suggestion).
    setSelected(value ? (options.find((user) => String(user.id) === value) ?? selected) : null);
  }

  function select(user: UserOption) {
    setSelected(user);
    onChange(String(user.id), user);
    setOpen(false);
  }

  const belowMinQuery = query.trim().length < minQueryLength;
  const visibleOptions = belowMinQuery ? [] : options;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      onBlur={onBlur}
      label={selected ? userOptionLabel(selected) : null}
      placeholder={placeholder ?? t("selectUserPlaceholder")}
      searchPlaceholder={t("searchUsersNameEmailPlaceholder")}
      query={query}
      onQueryChange={setQuery}
      loading={loading}
      error={searchError ? t("couldNotSearchUsers") : null}
      empty={belowMinQuery ? t("typeToSearchUsers") : t("noMatchingUsersPeriod")}
      disabled={disabled}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
    >
      <CommandGroup>
        {visibleOptions.map((user) => (
          <ComboboxItem
            key={user.id}
            selected={String(user.id) === value}
            value={String(user.id)}
            onSelect={() => select(user)}
          >
            {userOptionLabel(user)}
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
