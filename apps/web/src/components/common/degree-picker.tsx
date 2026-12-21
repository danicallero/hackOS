"use client";

// Curated degree autocomplete. It mirrors the university directory's proposal
// limits on the API and stores only the stable catalog id in a response.
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { readServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

interface Degree {
  id: number;
  name: string;
}
type Props = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
};

export function DegreePicker({
  value,
  onChange,
  onBlur,
  disabled,
  className,
  placeholder,
  id,
  ...aria
}: Props) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [resolvedLabel, setResolvedLabel] = useState<{ id: string; name: string } | null>(null);
  const trimmedQuery = query.trim();
  // Only search once the picker opens (#1227). Results carry their query so
  // stale ones read as loading until the current query has answered.
  const { result, error: searchError } = useDebouncedSearch(
    query,
    async (q) => {
      const { degrees } = await readServerState(
        ["public", "degrees", { q: q || undefined }],
        (signal) =>
          api.get<{ degrees: Degree[] }>("/api/public/degrees", {
            query: { q: q || undefined },
            signal,
          }),
      );
      return { query: q, degrees };
    },
    { enabled: open, delayMs: 200 },
  );
  const options = result?.degrees ?? [];
  const loading = !searchError && result?.query !== trimmedQuery;
  const knownLabel = value ? options.find((item) => String(item.id) === value)?.name : null;
  useEffect(() => {
    if (!value || knownLabel || resolvedLabel?.id === value) return;
    let active = true;
    readServerState(["public", "degrees", { ids: value }], (signal) =>
      api.get<{ degrees: Degree[] }>("/api/public/degrees", { query: { ids: value }, signal }),
    )
      .then(({ degrees }) => {
        const match = degrees.find((degree) => String(degree.id) === value);
        if (active && match) setResolvedLabel({ id: value, name: match.name });
      })
      .catch((error) => console.error("[degree-picker] label lookup failed", error));
    return () => {
      active = false;
    };
  }, [value, knownLabel, resolvedLabel]);
  const select = (degree: Degree) => {
    onChange(String(degree.id));
    setResolvedLabel({ id: String(degree.id), name: degree.name });
    setQuery("");
    setOpen(false);
    onBlur?.();
  };
  const propose = async () => {
    const name = query.trim();
    if (!name || status !== "authenticated") return;
    const degree = await api.post<Degree>("/api/public/degrees/propose", { name });
    toast.success(t("degreeAdded"), { compactTitle: t("toastAddDegree") });
    select(degree);
  };
  const currentLabel = knownLabel ?? (resolvedLabel?.id === value ? resolvedLabel.name : null);
  const canPropose =
    status === "authenticated" &&
    query.trim().length > 1 &&
    !loading &&
    !options.some((item) => normalizeSearchText(item.name) === normalizeSearchText(query));
  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      onBlur={onBlur}
      label={currentLabel}
      placeholder={placeholder ?? t("selectDegreePlaceholder")}
      searchPlaceholder={t("searchDegreesPlaceholder")}
      query={query}
      onQueryChange={setQuery}
      loading={loading}
      loadingText={t("loading")}
      error={searchError ? t("couldNotLoadDegrees") : null}
      empty={t("typeToSearchDegrees")}
      disabled={disabled}
      className={className}
      id={id}
      {...aria}
    >
      <CommandGroup>
        {options.map((degree) => (
          <ComboboxItem
            key={degree.id}
            selected={String(degree.id) === value}
            value={String(degree.id)}
            onSelect={() => select(degree)}
          >
            <span className="min-w-0 whitespace-normal wrap-anywhere">{degree.name}</span>
          </ComboboxItem>
        ))}
        {canPropose && (
          <CommandItem value={`propose-${query}`} onSelect={() => void propose()}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addQuotedInline", { query: query.trim() })}
          </CommandItem>
        )}
      </CommandGroup>
    </ComboboxShell>
  );
}
