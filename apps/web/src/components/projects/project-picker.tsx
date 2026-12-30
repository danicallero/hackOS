"use client";

import { useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useLocale } from "@/lib/i18n";
import { loadStaffProjectPage } from "@/lib/native-projects";

const RESULT_LIMIT = 20;

/** Server-searched project chooser for a challenge's entered projects (H60). */
export function ProjectPicker({
  challengeId,
  excludeIds,
  onChange,
  disabled,
  className,
  placeholder,
  id,
}: {
  challengeId: number;
  excludeIds: readonly number[];
  onChange: (repoId: number) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  id?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { result, loading, error } = useDebouncedSearch(
    query,
    async (q, signal) =>
      (
        await loadStaffProjectPage(
          { q: q || undefined, challengeId, sort: "name", limit: RESULT_LIMIT, offset: 0 },
          signal,
        )
      ).repos,
    { enabled: open },
  );
  const options = (result ?? []).filter((repo) => !excludeIds.includes(repo.id));
  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={null}
      current={null}
      placeholder={placeholder ?? t("selectProjectPlaceholder")}
      searchPlaceholder={t("searchProjectsPlaceholder")}
      query={query}
      onQueryChange={setQuery}
      loading={loading}
      error={error ? t("couldNotLoadProjects") : null}
      empty={t("noMatchingProjectsPeriod")}
      disabled={disabled}
      className={className}
      id={id}
    >
      <CommandGroup>
        {options.map((repo) => (
          <ComboboxItem
            key={repo.id}
            value={String(repo.id)}
            onSelect={() => {
              onChange(repo.id);
              setOpen(false);
            }}
          >
            {repo.name}
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
