"use client";

// Built on Intl.supportedValuesOf, so there is no zone catalog to keep in sync.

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
    const list = Intl.supportedValuesOf("timeZone");
    return list.length > 0 ? list : FALLBACK_ZONES;
  } catch {
    return FALLBACK_ZONES;
  }
}

function offsetLabel(zone: string): string {
  try {
    // The zone-name part ("GMT+2") of an arbitrary candidate zone is needed, so no display preset
    // or event zone applies.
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
  className,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const zones = useMemo(() => allTimeZones(), []);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) {
      const first = zones.slice(0, 50);
      return value && !first.includes(value) ? [value, ...first] : first;
    }
    return zones
      .filter((zone) => normalizeSearchText(zone).replace(/_/g, " ").includes(q))
      .slice(0, 50);
  }, [zones, query, value]);

  const currentOffset = value ? offsetLabel(value) : "";

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={value ? value.replace(/_/g, " ") : null}
      current={value || null}
      placeholder={t("selectTimezonePlaceholder")}
      adornment={currentOffset && <span className="type-meta tabular-nums">{currentOffset}</span>}
      searchPlaceholder={t("searchTimezonePlaceholder")}
      query={query}
      onQueryChange={setQuery}
      empty={t("noTimezoneMatch")}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
    >
      <CommandGroup>
        {filtered.map((zone) => (
          <ComboboxItem
            key={zone}
            value={zone}
            onSelect={() => {
              onChange(zone);
              setOpen(false);
            }}
          >
            <span className="flex-1 truncate">{zone.replace(/_/g, " ")}</span>
            <span className="type-meta tabular-nums">{offsetLabel(zone)}</span>
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
