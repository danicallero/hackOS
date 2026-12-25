"use client";

// Backend-agnostic: callers supply `search`.

import { useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useLocale } from "@/lib/i18n";

export interface UserOption {
  id: number;
  email: string;
  name: string | null;
  surname: string | null;
  photoUrl?: string | null;
}

export function userOptionLabel(user: UserOption): string {
  const name = [user.name, user.surname].filter(Boolean).join(" ").trim();
  return name ? `${name}, ${user.email}` : user.email;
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
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-required": ariaRequired,
  "aria-invalid": ariaInvalid,
}: {
  value: string;
  onChange: (value: string, user: UserOption | null) => void;
  onBlur?: () => void;
  search: (query: string) => Promise<UserOption[]>;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  minQueryLength?: number;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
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
  } = useDebouncedSearch(query, search, {
    enabled: open,
    minLength: minQueryLength,
  });
  const options = result ?? [];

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
  const unlisted =
    result && !query.trim() && selected && !options.some((user) => user.id === selected.id);
  const visibleOptions = belowMinQuery ? [] : unlisted ? [selected, ...options] : options;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      onBlur={onBlur}
      label={selected ? userOptionLabel(selected) : null}
      current={value || null}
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
      aria-required={ariaRequired}
      aria-invalid={ariaInvalid}
    >
      <CommandGroup>
        {visibleOptions.map((user) => (
          <ComboboxItem key={user.id} value={String(user.id)} onSelect={() => select(user)}>
            {userOptionLabel(user)}
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
