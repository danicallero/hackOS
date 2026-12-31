"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useId, useState } from "react";
import { DragHandle, SortableItem, SortableOverlay } from "@/components/common/drag-handle";
import { InlineSelectCell, InlineTextCell } from "@/components/common/editable-cells";
import { EditableRowActions } from "@/components/common/editable-row-actions";
import { editableTableCellProps } from "@/components/common/editable-table-grid";
import { InfoHint } from "@/components/common/info-hint";
import { Modal } from "@/components/common/modal";
import { MultilingualProperty } from "@/components/common/multilingual-property";
import { PageSection } from "@/components/common/page-section";
import {
  DateProperty,
  DayProperty,
  DialogProperty,
  MultiSelectProperty,
  NumberProperty,
  Property,
  PropertyList,
  SelectProperty,
  SideColumn,
  TextProperty,
} from "@/components/common/property-list";
import { PublicationProperties } from "@/components/common/publication-properties";
import { SortableArea } from "@/components/common/sortable-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Visibility } from "@/lib/challenges";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useDemoRows } from "./demo-rows";
import { booleanProp, type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { PersonEditor } from "./list-specimens";
import { useCopyAndDelete } from "./people-demo";
import { designSystemHref, SAMPLE_PEOPLE, SAMPLE_ROLE_LABELS, type SamplePerson } from "./samples";

const ROLES = Object.keys(SAMPLE_ROLE_LABELS);
const people = SAMPLE_PEOPLE.slice(0, 3);
const [ADA] = people;

/** Long enough to see the saving state. */
const savingTime = () => new Promise((resolve) => setTimeout(resolve, 400));

type TextCellProps = Partial<
  Pick<React.ComponentProps<typeof InlineTextCell>, "multiline" | "maxLength" | "required">
> & {
  grid: string;
  field: MessageKey;
  values: readonly string[];
  fails?: boolean;
  /** Puts the old value back over a blank one. */
  restoresBlank?: boolean;
};

function InlineTextDemo({
  grid,
  field,
  values,
  fails = false,
  restoresBlank = false,
  ...cell
}: TextCellProps) {
  const { t } = useLocale();
  const [texts, setTexts] = useState([...values]);
  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead>{t(field)}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {values.map((initial, index) => (
          <TableRow key={initial}>
            <TableCell {...editableTableCellProps(grid, String(index), "text")}>
              <InlineTextCell
                {...cell}
                grid={grid}
                fieldLabel={t(field)}
                value={texts[index]}
                parse={restoresBlank ? (draft) => draft.trim() || texts[index] : undefined}
                placeholder={t("notSet")}
                errorMessage={t("designSystemSampleSaveError")}
                onSave={async (next) => {
                  await savingTime();
                  if (fails) throw new Error();
                  setTexts((current) => current.map((text, at) => (at === index ? next : text)));
                  return true;
                }}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const NAMES = people.map((person) => person.name);

function PillInRow() {
  const { t } = useLocale();
  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead>{t("name")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow className="bg-row-hover">
          <TableCell>
            <span className="bg-accent rounded-control -mx-1 block px-1">{ADA.name}</span>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function LongTextDemo({ grid, multiline }: { grid: string; multiline: boolean }) {
  const { t, language } = useLocale();
  return (
    <InlineTextDemo
      key={language}
      grid={grid}
      multiline={multiline}
      field="designSystemSampleDescription"
      values={[t("designSystemSampleRestoreWarning")]}
    />
  );
}

type SelectCellProps = {
  grid: string;
  clearable?: boolean;
  required?: boolean;
  badges?: boolean;
  empty?: boolean;
};

function InlineSelectDemo({
  grid,
  clearable = false,
  required = false,
  badges = false,
  empty = false,
}: SelectCellProps) {
  const { t } = useLocale();
  const [roles, setRoles] = useState<Record<string, string | null>>(
    Object.fromEntries(people.map((person) => [person.id, empty ? null : person.role])),
  );
  return (
    <Table className="table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead className="w-1/2">{t("name")}</TableHead>
          <TableHead>{t("colRole")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {people.slice(0, 2).map((person) => (
          <TableRow key={person.id}>
            <TableCell className="truncate">{person.name}</TableCell>
            <TableCell {...editableTableCellProps(grid, person.id, "role")}>
              <InlineSelectCell
                grid={grid}
                fieldLabel={t("colRole")}
                value={roles[person.id]}
                options={ROLES}
                labelForOption={(role) => t(SAMPLE_ROLE_LABELS[role])}
                renderValue={
                  badges
                    ? (role) => <span className="type-label">{t(SAMPLE_ROLE_LABELS[role])}</span>
                    : undefined
                }
                emptyLabel={clearable || required ? t("notSet") : undefined}
                required={required}
                errorMessage={t("designSystemSampleSaveError")}
                onSave={async (next) => {
                  await savingTime();
                  setRoles((current) => ({ ...current, [person.id]: next }));
                  return true;
                }}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PanelSelectDemo() {
  const { t } = useLocale();
  const [role, setRole] = useState<string>(ADA.role);
  return (
    <div className="max-w-xs space-y-1 px-1.5">
      <p className="type-meta">{t("colRole")}</p>
      <InlineSelectCell
        framed
        grid="ds-inline-framed"
        fieldLabel={t("colRole")}
        value={role}
        options={ROLES}
        labelForOption={(option) => t(SAMPLE_ROLE_LABELS[option])}
        errorMessage={t("designSystemSampleSaveError")}
        onSave={async (next) => {
          setRole(next ?? role);
          return true;
        }}
      />
    </div>
  );
}

function WrappingSelectDemo() {
  const { t } = useLocale();
  const options = ["designSystemSampleRestoreWarning", "designSystemSampleInfoBody"] as const;
  const [value, setValue] = useState<string>(options[0]);
  return (
    <div className="w-56">
      <Table className="table-fixed">
        <TableBody>
          <TableRow>
            <TableCell>
              <InlineSelectCell
                wrap
                grid="ds-inline-wrap"
                fieldLabel={t("designSystemSampleDescription")}
                value={value}
                options={[...options]}
                labelForOption={(option) => t(option as MessageKey)}
                errorMessage={t("designSystemSampleSaveError")}
                onSave={async (next) => {
                  setValue(next ?? options[0]);
                  return true;
                }}
              />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function RowActionsDemo({
  grid,
  icons = false,
  opens = false,
}: {
  grid: string;
  icons?: boolean;
  opens?: boolean;
}) {
  const { t } = useLocale();
  const { rows, setRows, remove, update } = useDemoRows(people);
  const [edited, setEdited] = useState<SamplePerson | null>(null);
  const [open, setOpen] = useState(false);
  const actionsFor = useCopyAndDelete(setRows, remove);
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead className="w-28" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((person) => {
            const shared = { grid, name: person.name, actions: actionsFor(person), icons };
            return (
              <TableRow key={person.id}>
                <TableCell>{person.name}</TableCell>
                <TableCell {...editableTableCellProps(grid, person.id, "actions")}>
                  {opens ? (
                    <EditableRowActions {...shared} href={designSystemHref("record")} />
                  ) : (
                    <EditableRowActions
                      {...shared}
                      onEdit={() => {
                        setEdited(person);
                        setOpen(true);
                      }}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <PersonEditor
        key={edited?.id}
        person={edited}
        open={open}
        onClose={() => setOpen(false)}
        onSave={(change) => edited && update(edited.id, change)}
      />
    </>
  );
}

function SortableDemo({
  overlay = false,
  locked = false,
}: {
  overlay?: boolean;
  locked?: boolean;
}) {
  const { t } = useLocale();
  const [items, setItems] = useState(people);
  const [lifted, setLifted] = useState<SamplePerson | null>(null);
  function handleDragEnd({ active, over }: DragEndEvent) {
    setLifted(null);
    if (!over || active.id === over.id) return;
    setItems((current) =>
      arrayMove(
        current,
        current.findIndex((item) => item.id === active.id),
        current.findIndex((item) => item.id === over.id),
      ),
    );
  }
  const row = (person: SamplePerson, handle?: Partial<React.ComponentProps<typeof DragHandle>>) => (
    <div className="flex items-center gap-2 rounded-control border bg-background px-(--inset-compact) py-2">
      <DragHandle
        {...handle}
        disabled={locked}
        label={t("dragToReorderAria", { name: person.name })}
      />
      <span className="min-w-0 truncate text-sm">{person.name}</span>
    </div>
  );
  return (
    <SortableArea
      onDragStart={({ active }) =>
        setLifted(items.find((person) => person.id === active.id) ?? null)
      }
      onDragCancel={() => setLifted(null)}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="w-full max-w-sm space-y-2">
          {items.map((person) => (
            <li key={person.id}>
              <SortableItem id={person.id} disabled={locked} hideWhileDragging={overlay}>
                {(handle) => row(person, handle)}
              </SortableItem>
            </li>
          ))}
        </ul>
      </SortableContext>
      {overlay && <SortableOverlay>{lifted && <div inert>{row(lifted)}</div>}</SortableOverlay>}
    </SortableArea>
  );
}

function HandleNames({ generic = false }: { generic?: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="w-full space-y-2 text-sm">
      {people.slice(0, 2).map((person) => {
        const label = generic ? t("moveAction") : t("dragToReorderAria", { name: person.name });
        return (
          <li key={person.id} className="flex items-center gap-2">
            <DragHandle label={label} />
            <span>{person.name}</span>
            <span className="ms-auto text-end type-meta">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

const inlineCellProps = [
  requiredProp("grid", "string", "dsPropInlineGrid"),
  requiredProp("fieldLabel", "string", "dsPropInlineFieldLabel"),
  requiredProp("errorMessage", "string", "dsPropInlineErrorMessage"),
];

export const INLINE_TEXT_CELL_DOC: ComponentDoc = {
  purpose: "dsDocInlineTextPurpose",
  usage: "dsDocInlineTextUsage",
  accessibility: "dsDocInlineTextA11y",
  preview: (
    <Preview className="block">
      <InlineTextDemo grid="ds-inline-text" field="name" values={NAMES} />
    </Preview>
  ),
  variantNotes: [
    { label: "multiline", text: "dsDocInlineTextMultiline" },
    { label: "maxLength", text: "dsDocInlineTextMaxLength" },
  ],
  variants: (
    <Preview className="block space-y-8">
      <LongTextDemo grid="ds-inline-multi" multiline />
      <div className="space-y-2">
        <p className="type-meta">{"maxLength={20}"}</p>
        <InlineTextDemo
          grid="ds-inline-max"
          field="name"
          values={NAMES.slice(0, 1)}
          maxLength={20}
        />
      </div>
    </Preview>
  ),
  states: (
    <Preview className="block space-y-8">
      <div className="space-y-2">
        <p className="type-meta">placeholder</p>
        <InlineTextDemo grid="ds-inline-empty" field="name" values={[""]} />
      </div>
      <div className="space-y-2">
        <p className="type-meta">errorMessage</p>
        <InlineTextDemo grid="ds-inline-error" field="name" values={NAMES.slice(0, 1)} fails />
      </div>
    </Preview>
  ),
  props: [
    requiredProp("value", "string", "dsPropInlineTextValue"),
    requiredProp(
      "onSave",
      "(next: string) => Promise<boolean | undefined | { error: string } | { undo: () => Promise<unknown> }>",
      "dsPropInlineTextSave",
    ),
    ...inlineCellProps,
    booleanProp("required", "dsPropInlineRequired"),
    prop("parse", "(draft: string) => string | null", "dsPropInlineParse"),
    prop("invalidMessage", "string", "dsPropInlineInvalidMessage"),
    prop("placeholder", "string", "dsPropInlineTextPlaceholder"),
    prop("inputPlaceholder", "string", "dsPropInlineInputPlaceholder"),
    prop("inputMode", "string", "dsPropInlineInputMode"),
    booleanProp("multiline", "dsPropInlineMultiline"),
    booleanProp("framed", "dsPropInlineFramed"),
    prop("maxLength", "number", "dsPropInlineMaxLength"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleCellStates",
      why: "dsRuleCellStatesWhy",
      do: {
        text: "dsRuleCellStatesDo",
        demo: <InlineTextDemo grid="ds-inline-box" field="name" values={NAMES.slice(0, 1)} />,
      },
      dont: { text: "dsRuleCellStatesDont", demo: <PillInRow /> },
    },
    {
      do: {
        text: "dsDocInlineTextDo1",
        demo: <LongTextDemo grid="ds-inline-do" multiline />,
      },
      dont: {
        text: "dsDocInlineTextDont1",
        demo: <LongTextDemo grid="ds-inline-dont" multiline={false} />,
      },
    },
    {
      rule: "dsRulePropertyDraft",
      why: "dsRulePropertyDraftWhy",
      do: {
        text: "dsRuleCellDraftDo",
        demo: <InlineTextDemo grid="ds-inline-draft" field="name" values={NAMES.slice(0, 1)} />,
      },
      dont: { text: "dsRulePropertyDraftDont" },
    },
    {
      rule: "dsRuleInlineRequired",
      why: "dsRuleInlineRequiredWhy",
      do: {
        text: "dsRuleInlineRequiredDo",
        demo: (
          <InlineTextDemo
            required
            grid="ds-inline-blank-do"
            field="name"
            values={NAMES.slice(0, 1)}
          />
        ),
      },
      dont: {
        text: "dsRuleInlineRequiredDont",
        demo: (
          <InlineTextDemo
            restoresBlank
            grid="ds-inline-blank-dont"
            field="name"
            values={NAMES.slice(0, 1)}
          />
        ),
      },
    },
  ],
  related: [
    "inline-select-cell",
    "editable-row-actions",
    "data-table",
    "property-list",
    "input",
    "inline-text-form",
  ],
};

export const INLINE_SELECT_CELL_DOC: ComponentDoc = {
  purpose: "dsDocInlineSelectPurpose",
  usage: "dsDocInlineSelectUsage",
  accessibility: "dsDocInlineSelectA11y",
  preview: (
    <Preview className="block">
      <InlineSelectDemo grid="ds-inline-select" />
    </Preview>
  ),
  variantNotes: [
    { label: "emptyLabel", text: "dsDocInlineSelectEmpty" },
    { label: "required", text: "dsDocInlineSelectRequired" },
    { label: "wrap", text: "dsDocInlineSelectWrap" },
  ],
  variants: (
    <Preview className="block space-y-8">
      <div className="space-y-2">
        <p className="type-meta">emptyLabel</p>
        <InlineSelectDemo grid="ds-inline-clear" clearable empty />
      </div>
      <div className="space-y-2">
        <p className="type-meta">required</p>
        <InlineSelectDemo grid="ds-inline-must" required empty />
      </div>
      <div className="space-y-2">
        <p className="type-meta">renderValue</p>
        <InlineSelectDemo grid="ds-inline-render" badges />
      </div>
      <div className="space-y-2">
        <p className="type-meta">framed</p>
        <PanelSelectDemo />
      </div>
      <div className="space-y-2">
        <p className="type-meta">wrap</p>
        <WrappingSelectDemo />
      </div>
    </Preview>
  ),
  props: [
    requiredProp("value", "string | null | undefined", "dsPropInlineSelectValue"),
    requiredProp("options", "string[]", "dsPropInlineSelectOptions"),
    requiredProp("labelForOption", "(value: string) => string", "dsPropInlineSelectLabel"),
    requiredProp(
      "onSave",
      "(next: string | null) => Promise<boolean | undefined>",
      "dsPropInlineSave",
    ),
    ...inlineCellProps,
    prop("emptyLabel", "string", "dsPropInlineSelectEmpty"),
    booleanProp("required", "dsPropInlineSelectRequired"),
    prop("renderValue", "(value: string) => ReactNode", "dsPropInlineSelectRender"),
    booleanProp("wrap", "dsPropInlineSelectWrap"),
    booleanProp("framed", "dsPropInlineSelectFramed"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocInlineSelectDo1",
        demo: <InlineSelectDemo grid="ds-inline-required" />,
      },
      dont: {
        text: "dsDocInlineSelectDont1",
        demo: <InlineSelectDemo grid="ds-inline-optional" clearable empty />,
      },
    },
  ],
  related: ["inline-text-cell", "select", "editable-row-actions", "data-table", "sponsor-sheet"],
};

function RowOfPencils({ named }: { named: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="w-full space-y-1 text-sm">
      {people.slice(0, 2).map((person) => {
        const name = named ? person.name : "";
        return (
          <li key={person.id} className="flex flex-wrap items-center gap-x-2">
            <span>{person.name}</span>
            <span className="ms-auto type-meta">{t("editRowAria", { name })}</span>
            <EditableRowActions
              grid={`ds-row-names-${named}`}
              name={name}
              actions={[]}
              href={designSystemHref("record")}
            />
          </li>
        );
      })}
    </ul>
  );
}

function RowActionsSample(props: React.ComponentProps<typeof RowActionsDemo>) {
  return (
    <div className="w-full">
      <RowActionsDemo {...props} />
    </div>
  );
}

export const EDITABLE_ROW_ACTIONS_DOC: ComponentDoc = {
  purpose: "dsDocEditableActionsPurpose",
  usage: "dsDocEditableActionsUsage",
  accessibility: "dsDocEditableActionsA11y",
  preview: (
    <Preview className="block">
      <RowActionsDemo grid="ds-row-menu" />
    </Preview>
  ),
  playground: ({ icons }) => <RowActionsSample grid="ds-row-playground" icons={icons === true} />,
  variantNotes: [
    {
      label: "href",
      title: "dsVariantRowActionsHref",
      text: "dsDocEditableActionsEdit",
      demo: <RowActionsSample grid="ds-row-link" opens />,
    },
    {
      label: "icons",
      title: "dsVariantRowActionsIcons",
      text: "dsDocEditableActionsIcons",
      demo: <RowActionsSample grid="ds-row-icons" icons />,
    },
  ],
  props: [
    requiredProp("grid", "string", "dsPropInlineGrid"),
    requiredProp("name", "string", "dsPropEditableActionsName"),
    requiredProp("actions", "RowAction[]", "dsPropEditableActionsActions"),
    prop("onEdit", "(trigger: HTMLButtonElement) => void", "dsPropEditableActionsOnEdit"),
    prop("href", "string", "dsPropEditableActionsHref"),
    booleanProp("icons", "dsPropEditableActionsIcons"),
  ],
  guidelines: [
    {
      rule: "dsRuleRowActionsName",
      why: "dsRuleRowActionsNameWhy",
      do: { text: "dsDocEditableActionsDo1", demo: <RowOfPencils named /> },
      dont: { text: "dsDocEditableActionsDont1", demo: <RowOfPencils named={false} /> },
    },
  ],
  related: ["row-actions", "inline-text-cell", "inline-select-cell", "data-table", "icon-button"],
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
  variants: (
    <Preview className="block">
      <MatrixRow label="hideWhileDragging">
        <SortableDemo overlay />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="disabled">
        <SortableDemo locked />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("id", "string", "dsPropSortableId"),
    requiredProp("children", "({ attributes, listeners }) => ReactNode", "dsPropSortableChildren"),
    prop("data", "Record<string, unknown>", "dsPropSortableData"),
    booleanProp("hideWhileDragging", "dsPropSortableHide"),
    prop("disabled", "boolean", "dsPropSortableDisabled"),
    requiredProp("DragHandle label", "string", "dsPropSortableLabel"),
    prop("DragHandle attributes", "DraggableAttributes", "dsPropSortableAttributes"),
    prop("DragHandle listeners", "DraggableSyntheticListeners", "dsPropSortableListeners"),
    prop("DragHandle disabled", "boolean", "dsPropSortableHandleDisabled"),
    prop("SortableArea onDragEnd", "(event: DragEndEvent) => void", "dsPropSortableDragEnd"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSortableDo1", demo: <HandleNames /> },
      dont: { text: "dsDocSortableDont1", demo: <HandleNames generic /> },
    },
  ],
  related: ["icon-button", "row-actions", "page-row"],
};

function PropertyListDemo({
  locked = false,
  stacked = false,
  fold = true,
}: {
  locked?: boolean;
  stacked?: boolean;
  fold?: boolean;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<string | null>("confirmed");
  const [notes, setNotes] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([ADA.role]);
  return (
    <PropertyList
      title={t("propertiesTitle")}
      stacked={stacked}
      fold={fold}
      className="w-full max-w-sm"
    >
      <SelectProperty
        label={t("statusColumn")}
        value={status}
        disabled={locked}
        options={[
          { value: "confirmed", label: t("confirmed") },
          { value: "pending", label: t("designSystemSamplePending") },
        ]}
        onSave={async (next) => setStatus(next)}
      />
      <MultiSelectProperty
        label={t("colRole")}
        value={roles}
        disabled={locked}
        options={ROLES.map((role) => ({ value: role, label: t(SAMPLE_ROLE_LABELS[role]) }))}
        onSave={async (next) => setRoles(next)}
      />
      <TextProperty
        label={t("staffNotesLabel")}
        value={notes}
        disabled={locked}
        multiline
        onSave={async (next) => setNotes(next)}
      />
      <Property label={t("email")}>{ADA.email}</Property>
      <Property label={t("projects")}>{"Open Campus"}</Property>
      <Property label={t("shirtSize")}>{"M"}</Property>
    </PropertyList>
  );
}

function BlankProperty({ dash = false }: { dash?: boolean }) {
  const { t } = useLocale();
  const [notes, setNotes] = useState<string | null>(dash ? "-" : null);
  return (
    <PropertyList title={t("propertiesTitle")} className="w-full">
      <TextProperty
        label={t("staffNotesLabel")}
        value={notes}
        onSave={async (next) => setNotes(next)}
      />
    </PropertyList>
  );
}

function FailedProperty({ blank = false }: { blank?: boolean }) {
  const { t } = useLocale();
  return (
    <PropertyList title={t("propertiesTitle")} className="w-full">
      <Property label={t("badge")}>
        {blank ? undefined : <span className="text-muted-foreground">{t("notAvailable")}</span>}
      </Property>
    </PropertyList>
  );
}

function DialogPropertyDemo() {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(ADA.email);
  const [draft, setDraft] = useState(ADA.email);
  return (
    <>
      <PropertyList title={t("propertiesTitle")} className="w-full">
        <DialogProperty
          label={t("email")}
          value={email}
          onOpen={() => {
            setDraft(email);
            setOpen(true);
          }}
        />
      </PropertyList>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("changePrimaryEmailTitle")}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              onClick={() => {
                setEmail(draft);
                setOpen(false);
              }}
            >
              {t("changeEmailAction")}
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Label htmlFor={id} required>
            {t("changePrimaryEmailLabel")}
          </Label>
          <Input
            id={id}
            type="email"
            aria-required
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
      </Modal>
    </>
  );
}

function RecordFieldsDemo() {
  const { t } = useLocale();
  const [name, setName] = useState("Open Campus");
  const [title, setTitle] = useState({ en: "Open data", es: "Datos abiertos", gl: "" });
  const [capacity, setCapacity] = useState<number | null>(null);
  const [closes, setCloses] = useState<string | null>("2027-02-20T22:00:00.000Z");
  const [planned, setPlanned] = useState<string | null>("2027-02-12");
  const [publication, setPublication] = useState<{
    visibility: Visibility;
    availableFrom: string | null;
  }>({ visibility: "hidden", availableFrom: "2027-02-12T09:00:00.000Z" });
  return (
    <PropertyList title={t("propertiesTitle")} fold={false} className="w-full">
      <TextProperty
        label={t("name")}
        value={name}
        required
        onSave={async (next) => setName(next)}
      />
      <MultilingualProperty
        label={t("titleLabel")}
        value={title}
        onSave={async (next) => setTitle(next)}
      />
      <NumberProperty
        label={t("colQuota")}
        value={capacity}
        emptyLabel={t("unlimitedPlaceholder")}
        onSave={async (next) => setCapacity(next)}
      />
      <DateProperty
        label={t("colCloses")}
        value={closes}
        emptyLabel={t("neverCloses")}
        onSave={async (next) => setCloses(next)}
      />
      <DayProperty
        label={t("campaignPlannedOn")}
        value={planned}
        onSave={async (next) => setPlanned(next)}
      />
      <PublicationProperties
        {...publication}
        hint={t("hintPublication")}
        onSave={async (next) => setPublication(next)}
      />
    </PropertyList>
  );
}

function CompactPropertyListDemo() {
  const { t } = useLocale();
  return (
    <PropertyList compact fold={false} title={t("propertiesTitle")} className="text-sm">
      <Property label={t("colRole")}>{t(SAMPLE_ROLE_LABELS[ADA.role])}</Property>
      <Property label={t("email")}>{ADA.email}</Property>
    </PropertyList>
  );
}

function LevelRecords({ level = true }: { level?: boolean }) {
  const { t } = useLocale();
  const list = level && "col-span-2 grid grid-cols-subgrid";
  return (
    <ul className="grid w-full grid-cols-[max-content_minmax(0,1fr)] gap-4">
      {[true, false].map((withEmail) => (
        <li key={String(withEmail)} className={cn("col-span-2", list)}>
          <PropertyList
            compact
            fold={false}
            title={t("propertiesTitle")}
            className={cn("text-sm", list, level && "[&>dl]:col-span-2 [&>dl]:grid-cols-subgrid")}
          >
            <Property label={t("colRole")}>{t(SAMPLE_ROLE_LABELS[ADA.role])}</Property>
            {withEmail && (
              <Property label={t("staffNotesLabel")}>{t("designSystemSampleSentence")}</Property>
            )}
          </PropertyList>
        </li>
      ))}
    </ul>
  );
}

function SideRecord({ titled = true }: { titled?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="grid w-full grid-cols-2 items-start gap-4">
      <PageSection prominent title={t("descriptionLabel")}>
        <p className="text-sm">{t("designSystemSampleSentence")}</p>
      </PageSection>
      <SideColumn value={titled && "section"}>
        <PropertyList title={t("propertiesTitle")} fold={false}>
          <Property label={t("colRole")}>{t(SAMPLE_ROLE_LABELS[ADA.role])}</Property>
        </PropertyList>
      </SideColumn>
    </div>
  );
}

/** Without `glyphs`, the same values with nothing that says which ones can be changed. */
function EditableValues({ glyphs = true }: { glyphs?: boolean }) {
  const { t } = useLocale();
  const [role, setRole] = useState<string | null>(ADA.role);
  const [notes, setNotes] = useState<string | null>(t("designSystemSampleSentence"));
  const roleLabel = role && t(SAMPLE_ROLE_LABELS[role]);
  return (
    <PropertyList title={t("propertiesTitle")} fold={false} className="w-full">
      {glyphs ? (
        <SelectProperty
          label={t("colRole")}
          value={role}
          options={ROLES.map((value) => ({ value, label: t(SAMPLE_ROLE_LABELS[value]) }))}
          onSave={async (next) => setRole(next)}
        />
      ) : (
        <Property label={t("colRole")}>{roleLabel}</Property>
      )}
      {glyphs ? (
        <TextProperty
          label={t("staffNotesLabel")}
          value={notes}
          onSave={async (next) => setNotes(next)}
        />
      ) : (
        <Property label={t("staffNotesLabel")}>{notes}</Property>
      )}
      <Property label={t("email")}>{ADA.email}</Property>
    </PropertyList>
  );
}

/** Without `aligned`, each info button right after its label, wherever that ends. */
function HintColumn({ aligned }: { aligned: boolean }) {
  const { t } = useLocale();
  const rows = [
    { label: t("colQuota"), value: "120" },
    { label: t("staffNotesLabel"), value: t("notSet") },
  ];
  if (aligned)
    return (
      <PropertyList title={t("propertiesTitle")} fold={false} className="w-full">
        {rows.map(({ label, value }) => (
          <Property key={label} label={label} hint={t("designSystemSampleInfoBody")}>
            {value}
          </Property>
        ))}
      </PropertyList>
    );
  return (
    <dl className="w-full space-y-3 text-sm">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-center gap-4">
          <dt className="flex items-center gap-1 type-meta">
            {label}
            <InfoHint label={label}>{t("designSystemSampleInfoBody")}</InfoHint>
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const PROPERTY_LIST_DOC: ComponentDoc = {
  purpose: "dsDocPropertyListPurpose",
  usage: "dsDocPropertyListUsage",
  accessibility: "dsDocPropertyListA11y",
  playground: ({ stacked, fold }) => (
    <PropertyListDemo stacked={stacked === true} fold={fold === true} />
  ),
  preview: (
    <Preview>
      <PropertyListDemo />
    </Preview>
  ),
  variants: (
    <>
      <MatrixRow label="compact">
        <CompactPropertyListDemo />
      </MatrixRow>
      <MatrixRow label="MultilingualProperty, NumberProperty, DateProperty, DayProperty, PublicationProperties">
        <RecordFieldsDemo />
      </MatrixRow>
      <MatrixRow label="DialogProperty">
        <DialogPropertyDemo />
      </MatrixRow>
    </>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="disabled">
        <PropertyListDemo locked />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropPropertyListTitle"),
    prop("fold", "boolean", "dsPropPropertyListFold", "true"),
    booleanProp("stacked", "dsPropPropertyListStacked"),
    { ...booleanProp("compact", "dsPropPropertyListCompact"), fixed: true },
    prop("className", "string", "dsPropClassName"),
    requiredProp("Property label", "string", "dsPropPropertyListLabel"),
    prop("Property children", "ReactNode", "dsPropPropertyListValue"),
    prop("Property hint", "ReactNode", "dsPropPropertyHint"),
    requiredProp("DialogProperty onOpen", "() => void", "dsPropDialogPropertyOpen"),
    requiredProp("TextProperty label", "string", "dsPropPropertyListLabel"),
    requiredProp("TextProperty value", "string | null", "dsPropPropertyListText"),
    requiredProp(
      "TextProperty onSave",
      "(next: string | null) => Promise<unknown>",
      "dsPropPropertyListSave",
    ),
    {
      ...booleanProp("TextProperty multiline", "dsPropPropertyListMultiline"),
      fixed: true,
    },
    {
      ...booleanProp("TextProperty required", "dsPropTextFormRequired"),
      fixed: true,
    },
    prop("TextProperty maxLength", "number", "dsPropInlineMaxLength"),
    prop("TextProperty validate", "(next: string) => string | null", "dsPropPropertyValidate"),
    prop("TextProperty emptyLabel", "string", "dsPropPropertyEmptyLabel"),
    {
      name: "TextProperty disabled",
      type: "boolean",
      fixed: true,
      description: "dsPropPropertyListDisabled",
    },
    requiredProp("MultilingualProperty value", "I18nText", "dsPropPropertyMultilingual"),
    prop("MultilingualProperty onSaved", "(next: I18nText) => void", "dsPropPropertyOnSaved"),
    requiredProp("NumberProperty value", "number | null", "dsPropPropertyNumber"),
    prop("NumberProperty min", "0 | 1", "dsPropPropertyNumberMin", "1"),
    requiredProp("DateProperty value", "string | null", "dsPropPropertyDate"),
    requiredProp("DayProperty value", "string | null", "dsPropPropertyDay"),
    requiredProp(
      "PublicationProperties onSave",
      "(next: { visibility, availableFrom }) => Promise<unknown>",
      "dsPropPublicationPropertiesSave",
    ),
    requiredProp("SelectProperty label", "string", "dsPropPropertyListLabel"),
    requiredProp("SelectProperty value", "string | null", "dsPropPropertyListText"),
    requiredProp("SelectProperty options", "{ value, label }[]", "dsPropPropertyListOptions"),
    requiredProp(
      "SelectProperty onSave",
      "(next: string | null) => Promise<unknown>",
      "dsPropPropertyListSave",
    ),
    {
      name: "SelectProperty disabled",
      type: "boolean",
      fixed: true,
      description: "dsPropPropertyListDisabled",
    },
    requiredProp("MultiSelectProperty label", "string", "dsPropPropertyListLabel"),
    requiredProp("MultiSelectProperty value", "string[]", "dsPropPropertyListMulti"),
    requiredProp("MultiSelectProperty options", "{ value, label }[]", "dsPropPropertyListChoices"),
    requiredProp(
      "MultiSelectProperty onSave",
      "(next: string[]) => Promise<unknown>",
      "dsPropPropertyListSave",
    ),
    {
      name: "MultiSelectProperty disabled",
      type: "boolean",
      fixed: true,
      description: "dsPropPropertyListDisabled",
    },
  ],
  guidelines: [
    {
      rule: "dsRulePropertyHints",
      why: "dsRulePropertyHintsWhy",
      do: { text: "dsRulePropertyHintsDo", demo: <HintColumn aligned /> },
      dont: { text: "dsRulePropertyHintsDont", demo: <HintColumn aligned={false} /> },
    },
    {
      rule: "dsRulePropertyHome",
      why: "dsRulePropertyHomeWhy",
      do: { text: "dsRulePropertyHomeDo", demo: <RecordFieldsDemo /> },
      dont: { text: "dsRulePropertyHomeDont" },
    },
    {
      rule: "dsRulePropertyGlyph",
      why: "dsRulePropertyGlyphWhy",
      do: { text: "dsRulePropertyGlyphDo", demo: <EditableValues /> },
      dont: { text: "dsRulePropertyGlyphDont", demo: <EditableValues glyphs={false} /> },
    },
    {
      rule: "dsRulePropertyDraft",
      why: "dsRulePropertyDraftWhy",
      do: { text: "dsRulePropertyDraftDo", demo: <EditableValues /> },
      dont: { text: "dsRulePropertyDraftDont" },
    },
    {
      rule: "dsRulePropertyAlone",
      do: { text: "dsRulePropertyAloneDo" },
      dont: { text: "dsRulePropertyAloneDont" },
    },
    {
      rule: "dsRulePropertyLevel",
      do: { text: "dsRulePropertyLevelDo", demo: <LevelRecords /> },
      dont: { text: "dsRulePropertyLevelDont", demo: <LevelRecords level={false} /> },
    },
    {
      rule: "dsRulePropertySide",
      do: { text: "dsRulePropertySideDo", demo: <SideRecord /> },
      dont: { text: "dsRulePropertySideDont", demo: <SideRecord titled={false} /> },
    },
    {
      do: { text: "dsDocPropertyListDo1", demo: <BlankProperty /> },
      dont: { text: "dsDocPropertyListDont1", demo: <BlankProperty dash /> },
    },
    {
      do: { text: "dsDocPropertyListDo2", demo: <FailedProperty /> },
      dont: { text: "dsDocPropertyListDont2", demo: <FailedProperty blank /> },
    },
  ],
  related: [
    "record-layout",
    "side-panel-editor",
    "inline-text-cell",
    "figure-list",
    "select",
    "multi-select",
    "inline-text-form",
  ],
};
