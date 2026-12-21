"use client";

// Searchable timezone selector (settings audit: "replace free-form timezone
// entry with a searchable timezone selector"). Built on the IANA list the
// runtime already ships (Intl.supportedValuesOf), so it never drifts from
// what the server accepts — no separate catalog to keep in sync.

import { useMemo, useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup } from "@/components/ui/command";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";

const FALLBACK_ZONES = [
  "UTC",
  "Europe/Madrid",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/Bogota",
  "America/Sao_Paulo",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Australia/Sydney",
];

function allTimeZones(): string[] {
  try {
    // Not in every TS lib target yet; supported by all runtimes this app ships on.
    const list = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.("timeZone");
    if (list && list.length > 0) return list;
  } catch {
    // fall through to the static list
  }
  return FALLBACK_ZONES;
}

function offsetLabel(zone: string): string {
  try {
    // Not a display preset: we need the zone-name part ("GMT+2") of an arbitrary
    // candidate zone, so the event zone cannot apply here.
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    const name = parts.find((p) => p.type === "timeZoneName")?.value;
    return name ?? "";
  } catch {
    return "";
  }
}

export function TimezonePicker({
  id,
  value,
  onChange,
  disabled,
  className,
  placeholder,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: {
  id?: string;
  /** Selected IANA zone name (e.g. "Europe/Madrid"), or "" when unset. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const zones = useMemo(() => allTimeZones(), []);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return zones.slice(0, 50);
    return zones
      .filter((zone) => normalizeSearchText(zone).replace(/_/g, " ").includes(q))
      .slice(0, 50);
  }, [zones, query]);

  const currentOffset = value ? offsetLabel(value) : "";

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={value ? value.replace(/_/g, " ") : null}
      placeholder={placeholder ?? t("selectTimezonePlaceholder")}
      adornment={
        currentOffset && (
          <span className="text-muted-foreground text-xs tabular-nums">{currentOffset}</span>
        )
      }
      searchPlaceholder={t("searchTimezonePlaceholder")}
      query={query}
      onQueryChange={setQuery}
      empty={t("noTimezoneMatch")}
      disabled={disabled}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
    >
      <CommandGroup>
        {filtered.map((zone) => (
          <ComboboxItem
            key={zone}
            selected={zone === value}
            value={zone}
            onSelect={() => {
              onChange(zone);
              setOpen(false);
            }}
          >
            <span className="flex-1 truncate">{zone.replace(/_/g, " ")}</span>
            <span className="text-muted-foreground text-xs tabular-nums">{offsetLabel(zone)}</span>
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
