"use client";

// Text typed here is never thrown away: leaving the field resolves a pending search and, without a
// match, keeps the text in the manual fields.
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { optionRow } from "@/components/ui/option-row";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { type CityValue, formatCityValue, searchCities } from "@/lib/city-search";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { cn } from "@/lib/utils";

type Props = {
  value: CityValue;
  onChange: (value: CityValue) => void;
  onBlur?: () => void;
  disabled?: boolean;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
};

export type { CityValue };

const formatLocation = formatCityValue;

function parseTyped(text: string): CityValue {
  const [city = "", province = "", ...country] = text.split(",").map((part) => part.trim());
  return { city, province, country: country.join(", ") };
}

export function CityPicker({ value, onChange, onBlur, id, disabled, ...aria }: Props) {
  const { t, language } = useLocale();
  const listId = useId();
  const [options, setOptions] = useState<CityValue[]>([]);
  const [open, setOpen] = useState(false);
  const [manual, setManual] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "empty" | "error">("idle");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState(() => formatLocation(value));
  const [settling, setSettling] = useState(false);
  const label = formatLocation(value);
  const closeTimer = useRef<number>(undefined);

  // A draft can change outside this picker (autosave). Follow it only when the stored value
  // changes, so typing is never overwritten.
  useEffect(() => {
    setQuery(label);
  }, [label]);

  const search = query.trim();
  const dirty =
    normalizeSearchText(query)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() !==
    normalizeSearchText(label)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();

  useEffect(() => {
    setOptions([]);
    setActiveIndex(-1);
    if (manual || !dirty || search.length < 2) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await searchCities(search, language, controller.signal);
      if (controller.signal.aborted) return;
      setOptions(result.cities);
      setStatus(result.cities.length ? "idle" : result.failed ? "error" : "empty");
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, language, manual, dirty]);

  function settle() {
    const typed = parseTyped(search);
    const exact = options.find(
      (city) =>
        normalizeSearchText(city.city)
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim() ===
          normalizeSearchText(typed.city)
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim() &&
        (!typed.province ||
          normalizeSearchText(formatLocation(city))
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim()
            .includes(
              normalizeSearchText(typed.province)
                .replace(/[^\p{L}\p{N}]+/gu, " ")
                .trim(),
            )),
    );
    if (exact) {
      selectCity(exact);
      return;
    }
    onChange(typed);
    setManual(true);
    onBlur?.();
  }
  const settleAfterSearch = useEffectEvent(settle);
  useEffect(() => {
    if (!settling || status === "loading") return;
    setSettling(false);
    settleAfterSearch();
  }, [settling, status]);

  function selectCity(city: CityValue) {
    onChange(city);
    setQuery(formatLocation(city));
    setOpen(false);
    onBlur?.();
  }

  if (manual) {
    return (
      <fieldset className="space-y-2" aria-labelledby={aria["aria-labelledby"]}>
        {(["city", "province", "country"] as const).map((field) => {
          const fieldId = field === "city" ? (id ?? `${listId}-city`) : `${listId}-${field}`;
          return (
            <div key={field} className="space-y-1">
              <Label
                id={`${listId}-${field}-label`}
                htmlFor={fieldId}
                required={Boolean(aria["aria-required"])}
              >
                {t(
                  field === "city"
                    ? "cityLabel"
                    : field === "country"
                      ? "countryPlaceholder"
                      : "province",
                )}
              </Label>
              <Input
                id={fieldId}
                value={value[field]}
                disabled={disabled}
                onChange={(event) => onChange({ ...value, [field]: event.target.value })}
                onBlur={onBlur}
                {...aria}
                aria-required={aria["aria-required"]}
                aria-labelledby={`${listId}-${field}-label`}
              />
            </div>
          );
        })}
        <Button type="button" variant="link" disabled={disabled} onClick={() => setManual(false)}>
          {t("citySearch")}
        </Button>
      </fieldset>
    );
  }

  return (
    <div className="relative">
      <Popover open={open && options.length > 0}>
        <PopoverAnchor className="relative block">
          <MapPinIcon
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            id={id}
            value={query}
            disabled={disabled}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={(event) => {
              window.clearTimeout(closeTimer.current);
              event.currentTarget.select();
              setSettling(false);
              setOpen(true);
            }}
            onBlur={() => {
              // Closing at once would remove the status line and move "Enter manually" from under
              // the pointer before its click lands.
              closeTimer.current = window.setTimeout(() => {
                setOpen(false);
                if (dirty && search.length > 0) setSettling(true);
                else onBlur?.();
              }, 150);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setOpen(true);
                setActiveIndex((index) =>
                  options.length
                    ? (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
                      options.length
                    : -1,
                );
              } else if (event.key === "Enter" && open) {
                event.preventDefault();
                if (options[activeIndex]) selectCity(options[activeIndex]);
              } else if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            placeholder={t("cityPlaceholder")}
            className="pl-9"
            role="combobox"
            aria-controls={open && options.length > 0 ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={
              open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
            }
            aria-expanded={open && options.length > 0}
            {...aria}
          />
        </PopoverAnchor>
        <PopoverContent
          role="presentation"
          align="start"
          className="w-(--radix-popover-trigger-width) p-0"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={() => setOpen(false)}
        >
          <div id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
            {options.map((city, index) => (
              <PlainButton
                key={`${city.city}-${city.province}-${city.country}`}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === activeIndex}
                className={cn(
                  optionRow,
                  "w-full text-left hover:bg-accent hover:text-foreground aria-selected:bg-accent aria-selected:text-foreground",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectCity(city)}
              >
                {[city.city, city.province, city.country].filter(Boolean).join(", ")}
              </PlainButton>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {open && status !== "idle" && (
        <p role="status" className="text-muted-foreground mt-1 text-sm">
          {t(
            status === "loading"
              ? "searchingEllipsis"
              : status === "error"
                ? "searchFailed"
                : "noResultsLabel",
          )}
        </p>
      )}
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-(--target-min) py-1 pointer-coarse:min-h-control"
        disabled={disabled}
        onClick={() => {
          // Left to the timer of the blur, what was searched would replace what is typed meanwhile.
          window.clearTimeout(closeTimer.current);
          setSettling(false);
          setOpen(false);
          if (dirty && search.length > 0) settle();
          setManual(true);
        }}
      >
        {t("cityEnterManually")}
      </Button>
    </div>
  );
}
