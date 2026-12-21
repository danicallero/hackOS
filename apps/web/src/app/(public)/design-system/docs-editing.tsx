"use client";

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { InlineSelectCell, InlineTextCell } from "@/components/common/editable-cells";
import { EditableRowActions } from "@/components/common/editable-row-actions";
import { editableTableCellProps } from "@/components/common/editable-table-grid";
import {
  MultiSelectProperty,
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import type { RowAction } from "@/components/common/row-actions";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, Preview } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

const ROLES = ["Participant", "Mentor", "Judge", "Sponsor"];
const people = SAMPLE_PEOPLE.slice(0, 3);

type Row = { id: string; name: string; role: string };

function useRows() {
  const [rows, setRows] = useState<Row[]>(() =>
    people.map(({ id, name, role }) => ({ id, name, role })),
  );
  const update = (id: string, change: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  return [rows, update, setRows] as const;
}

function useCellLabels() {
  const { t } = useLocale();
  return { errorMessage: t("designSystemSampleError"), errorTitle: t("designSystemSampleError") };
}

function InlineTextDemo({ multiline = false }: { multiline?: boolean }) {
  const { t } = useLocale();
  const grid = multiline ? "ds-inline-multi" : "ds-inline-text";
  const errors = useCellLabels();
  const [rows, update] = useRows();
  const [notes, setNotes] = useState<Record<string, string>>({
    "1": "Wrote the first program for the Analytical Engine.",
  });
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-1/3">{t("name")}</TableHead>
          {multiline && <TableHead>{t("designSystemSampleDescription")}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="relative" {...editableTableCellProps(grid, row.id, "name")}>
              <InlineTextCell
                grid={grid}
                fieldLabel={t("name")}
                value={row.name}
                onSave={async (name) => {
                  update(row.id, { name });
                  return true;
                }}
                {...errors}
              />
            </TableCell>
            {multiline && (
              <TableCell
                className="relative"
                {...editableTableCellProps(grid, row.id, "description")}
              >
                <InlineTextCell
                  multiline
                  grid={grid}
                  fieldLabel={t("designSystemSampleDescription")}
                  value={notes[row.id] ?? ""}
                  placeholder={t("designSystemSampleDescription")}
                  onSave={async (next) => {
                    setNotes((current) => ({ ...current, [row.id]: next }));
                    return true;
                  }}
                  {...errors}
                />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function InlineSelectDemo({ clearable = false }: { clearable?: boolean }) {
  const { t } = useLocale();
  const grid = clearable ? "ds-inline-clear" : "ds-inline-select";
  const errors = useCellLabels();
  const [rows, update] = useRows();
  const [roles, setRoles] = useState<Record<string, string | null>>(
    Object.fromEntries(rows.map((row) => [row.id, row.role])),
  );
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-1/3">{t("name")}</TableHead>
          <TableHead>{t("designSystemSampleRole")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>{row.name}</TableCell>
            <TableCell {...editableTableCellProps(grid, row.id, "role")}>
              <InlineSelectCell
                grid={grid}
                fieldLabel={t("designSystemSampleRole")}
                value={clearable ? roles[row.id] : row.role}
                options={ROLES}
                labelForOption={(option) => option}
                emptyLabel={clearable ? "—" : undefined}
                onSave={async (next) => {
                  if (clearable) setRoles((current) => ({ ...current, [row.id]: next }));
                  else update(row.id, { role: next ?? row.role });
                }}
                {...errors}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RowActionsDemo({ icons = false }: { icons?: boolean }) {
  const { t } = useLocale();
  const grid = icons ? "ds-row-icons" : "ds-row-menu";
  const actions: RowAction[] = [
    {
      id: "duplicate",
      label: t("duplicate"),
      icon: <PencilIcon aria-hidden="true" />,
      onSelect: () => {},
    },
    {
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      destructive: true,
      onSelect: () => {},
    },
  ];
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("name")}</TableHead>
          <TableHead className="w-28" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {people.map((person) => (
          <TableRow key={person.id}>
            <TableCell>{person.name}</TableCell>
            <TableCell {...editableTableCellProps(grid, person.id, "actions")}>
              <EditableRowActions
                grid={grid}
                name={person.name}
                actions={actions}
                icons={icons}
                onEdit={() => {}}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SortableDemo() {
  const { t } = useLocale();
  const sensors = useSortableSensors();
  const [items, setItems] = useState(people);
  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    setItems((current) =>
      arrayMove(
        current,
        current.findIndex((item) => item.id === active.id),
        current.findIndex((item) => item.id === over.id),
      ),
    );
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="w-full max-w-sm space-y-2">
          {items.map((person) => (
            <li key={person.id}>
              <SortableItem id={person.id}>
                {({ attributes, listeners }) => (
                  <div className="flex items-center gap-2 rounded-control border bg-background px-3 py-2">
                    <DragHandle
                      attributes={attributes}
                      listeners={listeners}
                      label={t("dragToReorderAria", { name: person.name })}
                    />
                    <span className="min-w-0 truncate text-sm">{person.name}</span>
                  </div>
                )}
              </SortableItem>
            </li>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export const INLINE_TEXT_CELL_DOC: ComponentDoc = {
  purpose: "dsDocInlineTextPurpose",
  usage: "dsDocInlineTextUsage",
  accessibility: "dsDocInlineTextA11y",
  preview: (
    <Preview className="block">
      <InlineTextDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "multiline", text: "dsDocInlineTextMultiline" },
    { label: "maxLength", text: "dsDocInlineTextMaxLength" },
  ],
  variants: (
    <Preview className="block">
      <InlineTextDemo multiline />
    </Preview>
  ),
  props: [
    { name: "grid", type: "string", description: "dsPropInlineGrid", required: true },
    { name: "value", type: "string", description: "dsPropInlineTextValue", required: true },
    { name: "fieldLabel", type: "string", description: "dsPropInlineFieldLabel", required: true },
    {
      name: "onSave",
      type: "(next: string) => Promise<boolean | undefined>",
      description: "dsPropInlineSave",
      required: true,
    },
    {
      name: "errorMessage, errorTitle",
      type: "string",
      description: "dsPropInlineError",
      required: true,
    },
    { name: "placeholder", type: "string", description: "dsPropInlineTextPlaceholder" },
    { name: "multiline", type: "boolean", default: "false", description: "dsPropInlineMultiline" },
    { name: "maxLength", type: "number", description: "dsPropInlineMaxLength" },
  ],
  guidelines: [{ do: { text: "dsDocInlineTextDo1" }, dont: { text: "dsDocInlineTextDont1" } }],
  related: ["inline-select-cell", "editable-row-actions", "input"],
};

export const INLINE_SELECT_CELL_DOC: ComponentDoc = {
  purpose: "dsDocInlineSelectPurpose",
  usage: "dsDocInlineSelectUsage",
  accessibility: "dsDocInlineSelectA11y",
  preview: (
    <Preview className="block">
      <InlineSelectDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "emptyLabel", text: "dsDocInlineSelectEmpty" },
    { label: "wrap", text: "dsDocInlineSelectWrap" },
  ],
  variants: (
    <Preview className="block">
      <InlineSelectDemo clearable />
    </Preview>
  ),
  props: [
    { name: "grid", type: "string", description: "dsPropInlineGrid", required: true },
    {
      name: "value",
      type: "string | null",
      description: "dsPropInlineSelectValue",
      required: true,
    },
    { name: "options", type: "string[]", description: "dsPropInlineSelectOptions", required: true },
    {
      name: "labelForOption",
      type: "(value: string) => string",
      description: "dsPropInlineSelectLabel",
      required: true,
    },
    { name: "fieldLabel", type: "string", description: "dsPropInlineFieldLabel", required: true },
    {
      name: "onSave",
      type: "(next: string | null) => Promise<boolean | undefined>",
      description: "dsPropInlineSave",
      required: true,
    },
    {
      name: "errorMessage, errorTitle",
      type: "string",
      description: "dsPropInlineError",
      required: true,
    },
    { name: "emptyLabel", type: "string", description: "dsPropInlineSelectEmpty" },
    {
      name: "renderValue",
      type: "(value: string) => ReactNode",
      description: "dsPropInlineSelectRender",
    },
    { name: "wrap", type: "boolean", default: "false", description: "dsPropInlineSelectWrap" },
  ],
  guidelines: [{ do: { text: "dsDocInlineSelectDo1" }, dont: { text: "dsDocInlineSelectDont1" } }],
  related: ["inline-text-cell", "select", "editable-row-actions"],
};

export const EDITABLE_ROW_ACTIONS_DOC: ComponentDoc = {
  purpose: "dsDocEditableActionsPurpose",
  usage: "dsDocEditableActionsUsage",
  accessibility: "dsDocEditableActionsA11y",
  preview: (
    <Preview className="block">
      <RowActionsDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "onEdit · href", text: "dsDocEditableActionsEdit" },
    { label: "icons", text: "dsDocEditableActionsIcons" },
  ],
  variants: (
    <Preview className="block">
      <RowActionsDemo icons />
    </Preview>
  ),
  props: [
    { name: "grid", type: "string", description: "dsPropInlineGrid", required: true },
    { name: "name", type: "string", description: "dsPropEditableActionsName", required: true },
    {
      name: "actions",
      type: "RowAction[]",
      description: "dsPropEditableActionsActions",
      required: true,
    },
    {
      name: "onEdit",
      type: "(trigger: HTMLButtonElement) => void",
      description: "dsPropEditableActionsOnEdit",
    },
    { name: "href", type: "string", description: "dsPropEditableActionsHref" },
    { name: "icons", type: "boolean", default: "false", description: "dsPropEditableActionsIcons" },
  ],
  guidelines: [
    { do: { text: "dsDocEditableActionsDo1" }, dont: { text: "dsDocEditableActionsDont1" } },
  ],
  related: ["row-actions", "inline-text-cell", "icon-button"],
};

export const SORTABLE_ITEM_DOC: ComponentDoc = {
  purpose: "dsDocSortablePurpose",
  usage: "dsDocSortableUsage",
  accessibility: "dsDocSortableA11y",
  preview: (
    <Preview>
      <SortableDemo />
    </Preview>
  ),
  props: [
    { name: "id", type: "string", description: "dsPropSortableId", required: true },
    {
      name: "children",
      type: "({ attributes, listeners }) => ReactNode",
      description: "dsPropSortableChildren",
      required: true,
    },
    { name: "data", type: "Record<string, unknown>", description: "dsPropSortableData" },
    {
      name: "hideWhileDragging",
      type: "boolean",
      default: "false",
      description: "dsPropSortableHide",
    },
    {
      name: "DragHandle label",
      type: "string",
      description: "dsPropSortableLabel",
      required: true,
    },
    {
      name: "DragHandle attributes, listeners",
      type: "useSortable()",
      description: "dsPropSortableHandle",
      required: true,
    },
    { name: "DragHandle disabled", type: "boolean", description: "dsPropSortableDisabled" },
  ],
  guidelines: [{ do: { text: "dsDocSortableDo1" }, dont: { text: "dsDocSortableDont1" } }],
  related: ["icon-button", "row-actions"],
};

function PropertyListDemo({ locked = false }: { locked?: boolean }) {
  const { t } = useLocale();
  const person = people[0];
  const [status, setStatus] = useState<string | null>("confirmed");
  const [notes, setNotes] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([person.role]);
  return (
    <PropertyList title={t("designSystemSampleProperties")} className="w-full max-w-sm">
      <SelectProperty
        label={t("statusColumn")}
        value={status}
        disabled={locked}
        options={[
          { value: "confirmed", label: t("confirmed") },
          { value: "waiting", label: t("waiting") },
        ]}
        onSave={async (next) => setStatus(next)}
      />
      <MultiSelectProperty
        label={t("colRole")}
        value={roles}
        disabled={locked}
        options={ROLES.map((role) => ({ value: role, label: role }))}
        onSave={async (next) => setRoles(next)}
      />
      <TextProperty
        label={t("staffNotesLabel")}
        value={notes}
        disabled={locked}
        multiline
        onSave={async (next) => setNotes(next)}
      />
      <Property label={t("email")}>{person.email}</Property>
    </PropertyList>
  );
}

export const PROPERTY_LIST_DOC: ComponentDoc = {
  purpose: "dsDocPropertyListPurpose",
  usage: "dsDocPropertyListUsage",
  accessibility: "dsDocPropertyListA11y",
  preview: (
    <Preview>
      <PropertyListDemo />
    </Preview>
  ),
  states: (
    <Preview>
      <PropertyListDemo locked />
    </Preview>
  ),
  props: [
    { name: "title", type: "string", description: "dsPropPropertyListTitle", required: true },
    { name: "fold", type: "boolean", default: "true", description: "dsPropPropertyListFold" },
    {
      name: "stacked",
      type: "boolean",
      default: "false",
      description: "dsPropPropertyListStacked",
    },
    {
      name: "TextProperty label / value / onSave",
      type: "string, string | null, function",
      description: "dsPropPropertyListText",
      required: true,
    },
    {
      name: "TextProperty multiline / maxLength",
      type: "boolean / number",
      description: "dsPropPropertyListMultiline",
    },
    {
      name: "SelectProperty options",
      type: "{ value, label }[]",
      description: "dsPropPropertyListOptions",
      required: true,
    },
    {
      name: "SelectProperty clearable",
      type: "boolean",
      default: "false",
      description: "dsPropPropertyListClearable",
    },
    {
      name: "MultiSelectProperty value",
      type: "string[]",
      description: "dsPropPropertyListMulti",
      required: true,
    },
    { name: "TextProperty disabled", type: "boolean", description: "dsPropPropertyListDisabled" },
  ],
  guidelines: [{ do: { text: "dsDocPropertyListDo1" }, dont: { text: "dsDocPropertyListDont1" } }],
  related: ["inline-text-cell", "select", "multi-select"],
};
