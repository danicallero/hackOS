"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { Fragment } from "react";
import { InlineSelectCell, InlineTextCell } from "@/components/common/editable-cells";
import { IconButton } from "@/components/common/icon-button";
import { InsertRowDivider } from "@/components/common/insert-row-divider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const LOCATIONS = ["totebag", "stand"] as const;
export type Location = (typeof LOCATIONS)[number];
export type Company = { id: number; name: string };
export type Draft = {
  enterpriseId: number;
  location: Location;
  item: string;
  observations: string;
};
export type Item = Draft & { id: number; enterpriseName?: string };

const GRID = "merch";
const COLUMNS = 5;
// Below 48rem of table width each row stacks: company, location, item, notes.
const ROW =
  "align-top @max-3xl:grid @max-3xl:grid-cols-[minmax(0,1fr)_auto] @max-3xl:gap-x-2 @max-3xl:py-2";
const CELL = "relative align-top whitespace-normal wrap-anywhere @max-3xl:px-1 @max-3xl:py-0.5";
const WIDE = "@max-3xl:col-span-2";
const SELECT = "-mx-1 @max-3xl:w-fit";
const ACTIONS = "text-right @max-3xl:col-start-2 @max-3xl:row-start-1";

function LocationTag({ location }: { location: Location }) {
  const { t } = useLocale();
  return (
    <span
      className={cn(
        "type-label text-(--brand-ink) inline-flex rounded-full px-2.5 py-0.5",
        location === "stand" ? "bg-(--brand-blue)" : "bg-(--brand-yellow)",
      )}
    >
      {t(location === "stand" ? "merchStand" : "merchTotebag")}
    </span>
  );
}

function cellProps(row: number, column: string) {
  return {
    "data-merch-cell": "true",
    "data-merch-row": row,
    "data-merch-column": column,
  };
}

function MerchRow({
  row,
  companies,
  groupStart,
  writable,
  onSave,
  onDelete,
}: {
  row: Item;
  companies: Company[];
  groupStart: boolean;
  writable: boolean;
  onSave: (row: Item, patch: Partial<Draft>) => Promise<void>;
  onDelete: (row: Item) => void;
}) {
  const { t } = useLocale();
  const nameOf = (id: string) =>
    companies.find((company) => String(company.id) === id)?.name ?? row.enterpriseName ?? "";
  const common = {
    grid: GRID,
    errorMessage: t("merchSaveError"),
    errorTitle: row.item,
  };

  async function save(patch: Partial<Draft>) {
    await onSave(row, patch);
    return true;
  }

  return (
    <TableRow className={cn(ROW, groupStart && "border-t-border border-t")}>
      <TableCell className={cn(CELL, "font-medium")} {...cellProps(row.id, "company")}>
        {writable && companies.length > 1 ? (
          <InlineSelectCell
            {...common}
            wrap
            className={SELECT}
            fieldLabel={t("merchCompany")}
            value={String(row.enterpriseId)}
            options={companies.map((company) => String(company.id))}
            labelForOption={nameOf}
            onSave={(next) => save({ enterpriseId: Number(next) })}
          />
        ) : (
          <span className="block py-1">{nameOf(String(row.enterpriseId))}</span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, WIDE)} {...cellProps(row.id, "location")}>
        {writable ? (
          <InlineSelectCell
            {...common}
            className={SELECT}
            fieldLabel={t("merchLocation")}
            value={row.location}
            options={[...LOCATIONS]}
            labelForOption={(value) => t(value === "stand" ? "merchStand" : "merchTotebag")}
            renderValue={(value) => <LocationTag location={value as Location} />}
            onSave={(next) => save({ location: next as Location })}
          />
        ) : (
          <span className="block py-1">
            <LocationTag location={row.location} />
          </span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, WIDE)} {...cellProps(row.id, "item")}>
        {writable ? (
          <InlineTextCell
            {...common}
            multiline
            maxLength={500}
            className="py-1"
            fieldLabel={t("merchItem")}
            value={row.item}
            onSave={async (next) => {
              const item = next.trim();
              // An item cannot be blank: leaving it empty restores the old name.
              return !item || item === row.item ? true : save({ item });
            }}
          />
        ) : (
          <span className="block py-1">{row.item}</span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, WIDE)} {...cellProps(row.id, "observations")}>
        {writable ? (
          <InlineTextCell
            {...common}
            multiline
            maxLength={5000}
            className="py-1"
            fieldLabel={t("merchObservations")}
            value={row.observations}
            onSave={async (next) =>
              next === row.observations ? true : save({ observations: next })
            }
          />
        ) : (
          <span className="block py-1 whitespace-pre-wrap">{row.observations}</span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, ACTIONS)}>
        {writable && (
          <IconButton
            variant="ghost"
            size="icon-sm"
            className="text-destructive"
            label={t("merchDeleteNamed", { item: row.item })}
            onClick={() => onDelete(row)}
          >
            <TrashIcon className="size-4" aria-hidden="true" />
          </IconButton>
        )}
      </TableCell>
    </TableRow>
  );
}

/** A row that does not exist yet, laid out in the same columns as the rest. */
function DraftRow({
  draft,
  companies,
  saving,
  onChange,
  onCancel,
  onCreate,
}: {
  draft: Draft;
  companies: Company[];
  saving: boolean;
  onChange: (draft: Draft) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  const { t } = useLocale();
  const ready = draft.item.trim().length > 0 && !saving;

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") onCancel();
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (ready) onCreate();
  }

  return (
    <TableRow className={cn(ROW, "bg-muted/40 hover:bg-muted/40")}>
      <TableCell className={cn(CELL, WIDE, "font-medium")}>
        {companies.length > 1 ? (
          <Select
            value={String(draft.enterpriseId)}
            onValueChange={(value) => onChange({ ...draft, enterpriseId: Number(value) })}
          >
            <SelectTrigger size="sm" className="w-full" aria-label={t("merchCompany")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {companies.map((company) => (
                <SelectItem key={company.id} value={String(company.id)}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="block py-1">{companies[0]?.name}</span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, WIDE)}>
        <Select
          value={draft.location}
          onValueChange={(location) => onChange({ ...draft, location: location as Location })}
        >
          <SelectTrigger size="sm" className="w-full" aria-label={t("merchLocation")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LOCATIONS.map((location) => (
              <SelectItem key={location} value={location}>
                {t(location === "stand" ? "merchStand" : "merchTotebag")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell className={cn(CELL, WIDE)}>
        <Input
          size="sm"
          autoFocus
          id="merch-draft-item"
          maxLength={500}
          aria-label={t("merchItem")}
          placeholder={t("merchItem")}
          value={draft.item}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange({ ...draft, item: event.target.value })}
        />
      </TableCell>
      <TableCell className={cn(CELL, WIDE)}>
        <Textarea
          rows={1}
          maxLength={5000}
          className="min-h-[var(--control-height-compact)] py-1"
          aria-label={t("merchObservations")}
          placeholder={t("merchObservations")}
          value={draft.observations}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange({ ...draft, observations: event.target.value })}
        />
        <div className="flex gap-2 pt-2">
          <Button size="sm" disabled={!ready} loading={saving} onClick={onCreate}>
            {t("addAction")}
          </Button>
          <Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
            {t("cancel")}
          </Button>
        </div>
      </TableCell>
      <TableCell className="@max-3xl:hidden" />
    </TableRow>
  );
}

export function MerchTable({
  rows,
  companies,
  writableIds,
  loading,
  empty,
  draft,
  saving,
  onDraftChange,
  onInsert,
  onCreate,
  onSave,
  onDelete,
}: {
  rows: Item[];
  companies: Company[];
  writableIds: Set<number>;
  loading: boolean;
  empty: React.ReactNode;
  draft: Draft | null;
  saving: boolean;
  onDraftChange: (draft: Draft | null) => void;
  onInsert: (enterpriseId: number) => void;
  onCreate: () => void;
  onSave: (row: Item, patch: Partial<Draft>) => Promise<void>;
  onDelete: (row: Item) => void;
}) {
  const { t } = useLocale();
  const draftRow = draft && (
    <DraftRow
      key="draft"
      draft={draft}
      companies={companies}
      saving={saving}
      onChange={onDraftChange}
      onCancel={() => onDraftChange(null)}
      onCreate={onCreate}
    />
  );
  const draftHasGroup = rows.some((row) => row.enterpriseId === draft?.enterpriseId);

  return (
    <div className="@container">
      <Table className="table-fixed @max-3xl:block">
        <colgroup className="@max-3xl:hidden">
          <col className="w-[18%]" />
          <col className="w-36" />
          <col className="w-[22%]" />
          <col />
          <col className="w-14" />
        </colgroup>
        <TableHeader className="@max-3xl:sr-only">
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("merchCompany")}</TableHead>
            <TableHead>{t("merchLocation")}</TableHead>
            <TableHead>{t("merchItem")}</TableHead>
            <TableHead>{t("merchObservations")}</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">{t("actionsColumn")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="@max-3xl:block">
          {loading &&
            [0, 1, 2].map((index) => (
              <TableRow key={index} className="hover:bg-transparent @max-3xl:block">
                <TableCell colSpan={COLUMNS} className="@max-3xl:block">
                  <Skeleton className="h-6 w-full" />
                </TableCell>
              </TableRow>
            ))}
          {rows.map((row, index) => {
            const next = rows[index + 1];
            const groupEnd = next?.enterpriseId !== row.enterpriseId;
            return (
              <Fragment key={row.id}>
                <MerchRow
                  row={row}
                  companies={companies}
                  writable={writableIds.has(row.enterpriseId)}
                  groupStart={index > 0 && rows[index - 1]?.enterpriseId !== row.enterpriseId}
                  onSave={onSave}
                  onDelete={onDelete}
                />
                {groupEnd && draft?.enterpriseId === row.enterpriseId && draftRow}
                {groupEnd && !draft && writableIds.has(row.enterpriseId) && (
                  <InsertRowDivider
                    className="@max-3xl:hidden"
                    colSpan={COLUMNS}
                    label={t("merchAddFor", {
                      company:
                        companies.find((company) => company.id === row.enterpriseId)?.name ?? "",
                    })}
                    onInsert={() => onInsert(row.enterpriseId)}
                  />
                )}
              </Fragment>
            );
          })}
          {!draftHasGroup && draftRow}
          {!loading && rows.length === 0 && !draft && (
            <TableRow className="hover:bg-transparent @max-3xl:block">
              <TableCell colSpan={COLUMNS} className="p-0 @max-3xl:block">
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
