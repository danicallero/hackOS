"use client";

// H12. Only the catalogue id is stored, never a free-text name.

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { readServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

type Directory = "universities" | "degrees";

interface Entry {
  id: number;
  name: string;
}

const COPY = {
  universities: {
    placeholder: "selectYourUniversityPlaceholder",
    search: "searchUniversitiesShortPlaceholder",
    empty: "typeToSearchUniversities",
    couldNotLoad: "couldNotLoadUniversities",
    numberFallback: "universityNumberFallback",
    added: "addedUniversityInline",
    addTitle: "toastSaveUniversity",
    couldNotAdd: "couldNotAddUniversity",
  },
  degrees: {
    placeholder: "selectDegreePlaceholder",
    search: "searchDegreesPlaceholder",
    empty: "typeToSearchDegrees",
    couldNotLoad: "couldNotLoadDegrees",
    numberFallback: "degreeNumberFallback",
    added: "degreeAdded",
    addTitle: "toastAddDegree",
    couldNotAdd: "couldNotSaveDegree",
  },
} as const satisfies Record<Directory, Record<string, MessageKey>>;

export function DirectoryPicker({
  directory,
  value,
  onChange,
  onBlur,
  disabled,
  id,
  ...aria
}: {
  directory: Directory;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
}) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const copy = COPY[directory];
  const path = `/api/public/${directory}`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [proposing, setProposing] = useState(false);
  // The id is kept with its name so a stale label cannot outlive a `value` change.
  const [resolvedLabel, setResolvedLabel] = useState<{ id: string; name: string } | null>(null);

  // A closed picker must not cost a request on every page that renders it (#1227). Results carry
  // their query so stale ones read as loading until the current query has answered.
  const trimmedQuery = query.trim();
  const { result, error: searchError } = useDebouncedSearch(
    query,
    async (q) => {
      const params = { q: q || undefined };
      const found = await readServerState(["public", directory, params], (signal) =>
        api.get<Record<Directory, Entry[]>>(path, { query: params, signal }),
      );
      return { query: q, entries: found[directory] };
    },
    { enabled: open, delayMs: 200, retryKey: searchAttempt },
  );
  const options = result?.entries ?? [];
  const loading = !searchError && result?.query !== trimmedQuery;

  const knownLabel = value ? (options.find((o) => String(o.id) === value)?.name ?? null) : null;

  useEffect(() => {
    if (!value || knownLabel || resolvedLabel?.id === value) return;
    let active = true;
    readServerState(["public", directory, { ids: value }], (signal) =>
      api.get<Record<Directory, Entry[]>>(path, { query: { ids: value }, signal }),
    )
      .then((found) => {
        const match = found[directory].find((o) => String(o.id) === value);
        if (active && match) setResolvedLabel({ id: value, name: match.name });
      })
      .catch((error) => console.error("[directory-picker] label lookup failed", error));
    return () => {
      active = false;
    };
  }, [directory, path, value, knownLabel, resolvedLabel]);

  function select(entry: Entry) {
    onChange(String(entry.id));
    onBlur?.();
    setResolvedLabel({ id: String(entry.id), name: entry.name });
    setQuery("");
    setOpen(false);
  }

  async function propose() {
    if (!trimmedQuery || status !== "authenticated") return;
    setProposing(true);
    try {
      const created = await api.post<Entry>(`${path}/propose`, { name: trimmedQuery });
      toast.success(t(copy.added, { name: created.name }), { compactTitle: t(copy.addTitle) });
      select(created);
    } catch (err) {
      // The session can expire after this authenticated-only action becomes
      // available. Point back to sign-in rather than presenting it as a
      // catalog-validation failure.
      toast.error(
        err instanceof ApiError && err.status === 401
          ? t("signIn")
          : apiErrorText(err, t, t(copy.couldNotAdd)),
        t(copy.addTitle),
      );
    } finally {
      setProposing(false);
    }
  }

  const exactMatch = options.some(
    (o) => normalizeSearchText(o.name) === normalizeSearchText(query),
  );
  const canPropose =
    status === "authenticated" &&
    !searchError &&
    trimmedQuery.length > 1 &&
    !exactMatch &&
    !loading;
  const asyncLabel = resolvedLabel?.id === value ? resolvedLabel.name : null;
  const label = value ? (knownLabel ?? asyncLabel ?? t(copy.numberFallback, { id: value })) : null;

  const unlisted = result && !trimmedQuery && value && label && !knownLabel;
  const listed = unlisted ? [{ id: Number(value), name: label }, ...options] : options;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      onBlur={onBlur}
      label={label}
      current={value || null}
      placeholder={t(copy.placeholder)}
      searchPlaceholder={t(copy.search)}
      query={query}
      onQueryChange={setQuery}
      loading={loading}
      loadingText={t("loading")}
      error={searchError ? t(copy.couldNotLoad) : null}
      errorCause={searchError}
      onRetry={() => setSearchAttempt((attempt) => attempt + 1)}
      empty={t(copy.empty)}
      disabled={disabled}
      id={id}
      {...aria}
    >
      <CommandGroup>
        {listed.map((o) => (
          <ComboboxItem key={o.id} value={String(o.id)} onSelect={() => select(o)}>
            <span className="min-w-0 whitespace-normal wrap-anywhere">{o.name}</span>
          </ComboboxItem>
        ))}
        {canPropose && (
          <CommandItem value={`propose-${query}`} onSelect={propose} disabled={proposing}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addQuotedInline", { query: trimmedQuery })}
          </CommandItem>
        )}
      </CommandGroup>
    </ComboboxShell>
  );
}
