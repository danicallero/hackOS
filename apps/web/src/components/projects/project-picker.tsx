"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { pickerTrigger, selectChevron } from "@/components/ui/field-styles";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useLocale } from "@/lib/i18n";
import { loadStaffProjectPage } from "@/lib/native-projects";

const RESULT_LIMIT = 20;

/** Server-searched project chooser for a challenge's entered projects (H60). */
export function ProjectPicker({
  challengeId,
  excludeIds,
  onSelect,
  disabled,
  id,
}: {
  challengeId: number;
  excludeIds: readonly number[];
  onSelect: (repoId: number) => void;
  disabled?: boolean;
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
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          className={pickerTrigger}
        >
          <span className="text-muted-foreground flex-1 truncate text-left">
            {t("selectProjectPlaceholder")}
          </span>
          <CaretDownIcon aria-hidden="true" className={selectChevron} />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="pointer-events-auto bg-popover text-popover-foreground z-overlay flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col rounded-control border shadow-floating outline-hidden"
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={t("projectNameLabel")}
              value={query}
              onValueChange={setQuery}
            />
            <CommandList aria-busy={loading || undefined} className="max-h-64 min-h-0 flex-1">
              {loading ? (
                <div role="status" className="text-muted-foreground px-2 py-6 text-center text-sm">
                  {t("searchingEllipsis")}
                </div>
              ) : error ? (
                <div role="alert" className="text-destructive px-2 py-6 text-center text-sm">
                  {t("couldNotLoadProjects")}
                </div>
              ) : options.length === 0 ? (
                <CommandEmpty>{t("noMatchingProjectsPeriod")}</CommandEmpty>
              ) : null}
              <CommandGroup>
                {options.map((repo) => (
                  <CommandItem
                    key={repo.id}
                    value={String(repo.id)}
                    onSelect={() => {
                      onSelect(repo.id);
                      setOpen(false);
                    }}
                  >
                    {repo.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
