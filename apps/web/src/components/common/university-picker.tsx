"use client";

// University autocomplete for the "university" application field kind (H12).
// Searches the public directory (GET /api/public/universities?q=) and lets an
// applicant propose a missing one (POST /api/public/universities/propose). The
// stored value is the university id as a string, keyed by the field in the
// response object; only the id is persisted, never a free-text name.

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useEffect, useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { readServerState } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

interface University {
  id: number;
  name: string;
}

export function UniversityPicker({
  value,
  onChange,
  onBlur,
  disabled,
  className,
  placeholder,
  allowPropose = true,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
}: {
  /** Selected university id as a string, or "" when unset. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  /** Shows the "add <query>" option for authenticated users when no exact match exists. */
  allowPropose?: boolean;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
}) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [proposing, setProposing] = useState(false);
  // The id/name pair last resolved via the by-id lookup below (a preset value
  // not present in the current search page, e.g. a reloaded draft) — kept
  // alongside its id so a stale label can't outlive a `value` change.
  const [resolvedLabel, setResolvedLabel] = useState<{ id: string; name: string } | null>(null);

  function retrySearch() {
    setSearchAttempt((attempt) => attempt + 1);
  }

  // The list is only needed once the picker opens; a closed picker must not
  // cost a request on every page that renders it (#1227). Results carry their
  // query so stale ones read as loading until the current query has answered.
  const trimmedQuery = query.trim();
  const { result, error: searchError } = useDebouncedSearch(
    query,
    async (q) => {
      const { universities } = await readServerState(
        ["public", "universities", { q: q || undefined }],
        (signal) =>
          api.get<{ universities: University[] }>("/api/public/universities", {
            query: { q: q || undefined },
            signal,
          }),
      );
      return { query: q, universities };
    },
    { enabled: open, delayMs: 200, retryKey: searchAttempt },
  );
  const options = result?.universities ?? [];
  const loading = !searchError && result?.query !== trimmedQuery;

  const knownLabel = value ? (options.find((o) => String(o.id) === value)?.name ?? null) : null;

  // Resolves the label for a preset value not in the current search page
  // (draft reload). `knownLabel`/the `resolvedLabel.id === value` check below
  // mean a `value` change clears the stale label without this effect having
  // to do it itself.
  useEffect(() => {
    if (!value || knownLabel || resolvedLabel?.id === value) return;
    let active = true;
    readServerState(["public", "universities", { ids: value }], (signal) =>
      api.get<{ universities: University[] }>("/api/public/universities", {
        query: { ids: value },
        signal,
      }),
    )
      .then(({ universities }) => {
        const match = universities.find((o) => String(o.id) === value);
        if (active && match) setResolvedLabel({ id: value, name: match.name });
      })
      .catch((error) => console.error("[university-picker] label lookup failed", error));
    return () => {
      active = false;
    };
  }, [value, knownLabel, resolvedLabel]);

  function select(u: University) {
    onChange(String(u.id));
    onBlur?.();
    setResolvedLabel({ id: String(u.id), name: u.name });
    // A changed selection is just that: it must not leave the previous search
    // text around to look like a second catalog proposal.
    setQuery("");
    setOpen(false);
  }

  async function propose() {
    const name = query.trim();
    if (!name || status !== "authenticated") return;
    setProposing(true);
    try {
      const created = await api.post<University>("/api/public/universities/propose", { name });
      toast.success(t("addedUniversityInline", { name: created.name }), {
        compactTitle: t("toastSaveUniversity"),
      });
      select(created);
      setQuery("");
    } catch (err) {
      // The session can expire after this authenticated-only action becomes
      // available. Point back to sign-in rather than presenting it as a
      // catalog-validation failure.
      toast.error(
        err instanceof ApiError && err.status === 401
          ? t("signIn")
          : apiErrorText(err, t, t("couldNotAddUniversity")),
        t("toastSaveUniversity"),
      );
    } finally {
      setProposing(false);
    }
  }

  const exactMatch = options.some(
    (o) => normalizeSearchText(o.name) === normalizeSearchText(query),
  );
  const canPropose =
    allowPropose &&
    status === "authenticated" &&
    !searchError &&
    query.trim().length > 1 &&
    !exactMatch &&
    !loading;
  const asyncLabel = resolvedLabel?.id === value ? resolvedLabel.name : null;
  const label = value
    ? (knownLabel ?? asyncLabel ?? t("universityNumberFallback", { id: value }))
    : null;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      onBlur={onBlur}
      label={label}
      placeholder={placeholder ?? t("selectYourUniversityPlaceholder")}
      searchPlaceholder={t("searchUniversitiesShortPlaceholder")}
      query={query}
      onQueryChange={setQuery}
      loading={loading}
      loadingText={t("loading")}
      error={searchError ? t("couldNotLoadUniversities") : null}
      onRetry={retrySearch}
      empty={t("typeToSearchUniversities")}
      disabled={disabled}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-required={ariaRequired}
    >
      <CommandGroup>
        {options.map((u) => (
          <ComboboxItem
            key={u.id}
            selected={String(u.id) === value}
            value={String(u.id)}
            onSelect={() => select(u)}
          >
            <span className="min-w-0 whitespace-normal wrap-anywhere">{u.name}</span>
          </ComboboxItem>
        ))}
        {canPropose && (
          <CommandItem value={`propose-${query}`} onSelect={propose} disabled={proposing}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("addQuotedInline", { query: query.trim() })}
          </CommandItem>
        )}
      </CommandGroup>
    </ComboboxShell>
  );
}
