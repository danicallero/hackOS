import { InlineSelectCell, InlineTextCell } from "@/components/common/editable-cells";
import type { SheetColumn, SheetRow } from "@/components/common/sponsor-sheet/types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const LOCATIONS = ["totebag", "stand"] as const;
export type Location = (typeof LOCATIONS)[number];
export type Draft = {
  enterpriseId: number;
  location: Location;
  item: string;
  observations: string;
};
export type Item = SheetRow & Draft;

export const locationKey = (location: Location) =>
  location === "stand" ? ("merchStand" as const) : ("merchTotebag" as const);

export function merchColumns(
  t: Translate,
  save: (row: Item, patch: Partial<Draft>) => Promise<void>,
): SheetColumn<Item, Draft>[] {
  const tag = (location: Location) => (
    <span
      className={cn(
        "type-label text-(--brand-ink) inline-flex rounded-full px-2.5 py-0.5",
        location === "stand" ? "bg-(--brand-blue)" : "bg-(--brand-yellow)",
      )}
    >
      {t(locationKey(location))}
    </span>
  );
  const editor = (grid: string, row: Item) => ({
    grid,
    errorMessage: t("merchSaveError"),
    errorTitle: row.item,
  });
  const saved = async (row: Item, patch: Partial<Draft>) => {
    await save(row, patch);
    return true;
  };

  return [
    {
      id: "location",
      label: t("merchLocation"),
      width: "w-36",
      cell: (row) => tag(row.location),
      detail: (row, { writable, grid, inPanel }) =>
        writable ? (
          <InlineSelectCell
            {...editor(grid, row)}
            framed={inPanel}
            className={inPanel ? undefined : "-mx-1 w-fit"}
            fieldLabel={t("merchLocation")}
            value={row.location}
            options={[...LOCATIONS]}
            labelForOption={(value) => t(locationKey(value as Location))}
            renderValue={inPanel ? undefined : (value) => tag(value as Location)}
            onSave={(next) => saved(row, { location: next as Location })}
          />
        ) : (
          <span className="block py-1">{tag(row.location)}</span>
        ),
      draft: ({ draft, patch }) => (
        <Select
          value={draft.location}
          onValueChange={(location) => patch({ location: location as Location })}
        >
          <SelectTrigger className="w-full" aria-label={t("merchLocation")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LOCATIONS.map((location) => (
              <SelectItem key={location} value={location}>
                {t(locationKey(location))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      id: "item",
      label: t("merchItem"),
      name: true,
      width: "w-[24%]",
      cell: (row) => <span className="block truncate type-row-title">{row.item}</span>,
      detail: (row, { writable, grid }) =>
        writable ? (
          <InlineTextCell
            {...editor(grid, row)}
            multiline
            maxLength={500}
            className="py-1"
            fieldLabel={t("merchItem")}
            value={row.item}
            onSave={async (next) => {
              const item = next.trim();
              // An item cannot be blank: leaving it empty restores the old name.
              return !item || item === row.item ? true : saved(row, { item });
            }}
          />
        ) : (
          <span className="block py-1">{row.item}</span>
        ),
      draft: ({ draft, patch, onKeyDown, autoFocusId }) => (
        <Input
          autoFocus
          id={autoFocusId}
          maxLength={500}
          aria-label={t("merchItem")}
          placeholder={t("merchItem")}
          value={draft.item}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ item: event.target.value })}
        />
      ),
    },
    {
      id: "observations",
      label: t("merchObservations"),
      attribute: (row) => row.observations || null,
      cell: (row) => <span className="block truncate">{row.observations}</span>,
      detail: (row, { writable, grid }) =>
        writable ? (
          <InlineTextCell
            {...editor(grid, row)}
            multiline
            maxLength={5000}
            className="py-1"
            fieldLabel={t("merchObservations")}
            value={row.observations}
            onSave={async (next) =>
              next === row.observations ? true : saved(row, { observations: next })
            }
          />
        ) : (
          <span className="block py-1 whitespace-pre-wrap">{row.observations}</span>
        ),
      draft: ({ draft, patch, onKeyDown }) => (
        <Textarea
          rows={1}
          maxLength={5000}
          className="min-h-control py-1"
          aria-label={t("merchObservations")}
          placeholder={t("merchObservations")}
          value={draft.observations}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ observations: event.target.value })}
        />
      ),
    },
  ];
}
