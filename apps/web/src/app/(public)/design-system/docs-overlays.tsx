"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useId, useState } from "react";
import { Property, PropertyList } from "@/components/common/property-list";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  booleanProp,
  type ComponentDoc,
  Preview,
  type PropRow,
  prop,
  requiredProp,
} from "./doc-kit";
import { DrawnDialog, DrawnMenu, DrawnMenuItem } from "./overlay-samples";
import { SAMPLE_PEOPLE } from "./samples";

const OPEN_PROPS: PropRow[] = [
  prop("open", "boolean", "dsPropOverlayOpen"),
  prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
  booleanProp("defaultOpen", "dsPropOverlayDefaultOpen"),
];

function SheetDemo({ side, label }: { side: "left" | "right"; label: string }) {
  const { t } = useLocale();
  const person = SAMPLE_PEOPLE[0];
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">{label}</Button>
      </SheetTrigger>
      <SheetContent side={side} aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>{t("designSystemSampleProperties")}</SheetTitle>
        </SheetHeader>
        <div className="px-4">
          <PropertyList title={t("designSystemSampleProperties")} fold={false}>
            <Property label={t("name")}>{person.name}</Property>
            <Property label={t("email")}>{person.email}</Property>
          </PropertyList>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function SheetPreview() {
  const { t } = useLocale();
  return <SheetDemo side="right" label={t("designSystemSampleProperties")} />;
}

function RecordSample({ stacked }: { stacked: boolean }) {
  const { t } = useLocale();
  const record = (
    <DrawnDialog
      title={t("editProject")}
      fields={[t("name"), t("notesLabel")]}
      confirm={t("saveChanges")}
    />
  );
  return stacked ? (
    <div className="relative w-full max-w-xs pr-6 pb-6">
      {record}
      <div className="absolute top-6 left-6 w-full">
        <DrawnDialog title={t("notesLabel")} confirm={t("saveChanges")} />
      </div>
    </div>
  ) : (
    record
  );
}

export const SHEET_DOC: ComponentDoc = {
  purpose: "dsDocSheetPurpose",
  usage: "dsDocSheetUsage",
  accessibility: "dsDocSheetA11y",
  preview: (
    <Preview>
      <SheetPreview />
    </Preview>
  ),
  variants: (
    <Preview>
      <SheetDemo side="left" label="left" />
      <SheetDemo side="right" label="right" />
    </Preview>
  ),
  props: [
    ...OPEN_PROPS,
    booleanProp("SheetTrigger asChild", "dsPropOverlayTriggerAsChild"),
    prop("SheetContent side", '"left" | "right"', "dsPropSheetSide", '"right"'),
    prop("SheetContent showCloseButton", "boolean", "dsPropSheetCloseButton", "true"),
    prop("SheetContent onCloseAutoFocus", "(event: Event) => void", "dsPropOverlayCloseFocus"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSheetDo1", demo: <RecordSample stacked={false} /> },
      dont: { text: "dsDocSheetDont1", demo: <RecordSample stacked /> },
    },
  ],
  related: ["side-panel-editor", "modal"],
};

function PopoverDemo({ align, label }: { align?: "start" | "center" | "end"; label: string }) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(t("designSystemSampleRoom"));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline">{label}</Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-64" aria-label={t("designSystemSampleRename")}>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setName(String(new FormData(event.currentTarget).get("name")));
            setOpen(false);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={id}>{t("name")}</Label>
            <Input id={id} name="name" defaultValue={name} required />
          </div>
          <Button type="submit" className="w-full">
            {t("saveChanges")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function PopoverPreview() {
  const { t } = useLocale();
  return <PopoverDemo label={t("designSystemSampleRename")} />;
}

function PopoverSample({ clipped }: { clipped: boolean }) {
  const list = (
    <DrawnMenu>
      {SAMPLE_PEOPLE.slice(0, 4).map((person) => (
        <DrawnMenuItem key={person.id}>{person.name}</DrawnMenuItem>
      ))}
    </DrawnMenu>
  );
  return clipped ? (
    <div className="h-20 w-full max-w-56 overflow-hidden rounded-surface border p-2">{list}</div>
  ) : (
    list
  );
}

export const POPOVER_DOC: ComponentDoc = {
  purpose: "dsDocPopoverPurpose",
  usage: "dsDocPopoverUsage",
  accessibility: "dsDocPopoverA11y",
  preview: (
    <Preview>
      <PopoverPreview />
    </Preview>
  ),
  variants: (
    <Preview>
      {(["start", "center", "end"] as const).map((align) => (
        <PopoverDemo key={align} align={align} label={align} />
      ))}
    </Preview>
  ),
  props: [
    ...OPEN_PROPS,
    booleanProp("modal", "dsPropPopoverModal"),
    booleanProp("PopoverTrigger asChild", "dsPropOverlayTriggerAsChild"),
    prop("PopoverContent aria-label", "string", "dsPropPopoverName"),
    prop("PopoverContent align", '"start" | "center" | "end"', "dsPropPopoverAlign", '"center"'),
    prop(
      "PopoverContent side",
      '"top" | "right" | "bottom" | "left"',
      "dsPropOverlaySide",
      '"bottom"',
    ),
    prop("PopoverContent sideOffset", "number", "dsPropPopoverOffset", "4"),
    prop("PopoverContent collisionPadding", "number", "dsPropPopoverPadding", "8"),
    booleanProp("PopoverAnchor asChild", "dsPropPopoverAnchor"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPopoverDo1", demo: <PopoverSample clipped={false} /> },
      dont: { text: "dsDocPopoverDont1", demo: <PopoverSample clipped /> },
    },
    {
      rule: "dsRulePopoverName",
      why: "dsRulePopoverNameWhy",
      do: { text: "dsRulePopoverNameDo", demo: <PopoverPreview /> },
      dont: { text: "dsRulePopoverNameDont" },
    },
  ],
  related: ["dropdown-menu", "info-hint", "tooltip", "select", "modal"],
};

function MenuDemo() {
  const { t } = useLocale();
  const say = (key: MessageKey) => () => toast.info(t(key));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="outline" label={t("designSystemSampleMore")}>
          <DotsThreeIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={say("designSystemSampleEdit")}>
          {t("designSystemSampleEdit")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={say("duplicate")}>{t("duplicate")}</DropdownMenuItem>
        <DropdownMenuItem disabled>{t("rename")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={say("designSystemSampleDeleted")}>
          {t("deleteAction")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuChoicesDemo() {
  const { t } = useLocale();
  const [shown, setShown] = useState(true);
  const [sort, setSort] = useState("name");
  const [room, setRoom] = useState("North");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">{t("designSystemSampleView")}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuCheckboxItem checked={shown} onCheckedChange={setShown}>
          {t("designSystemSampleShowConfirmed")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel inset>{t("designSystemSampleSortBy")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={setSort}>
          <DropdownMenuRadioItem value="name">{t("name")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="date">{t("designSystemSampleDate")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger inset>{t("designSystemSampleMoveTo")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={room} onValueChange={setRoom}>
              {["North", "South"].map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {option}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuSample({ destructiveLast }: { destructiveLast: boolean }) {
  const { t } = useLocale();
  const remove = <DrawnMenuItem destructive>{t("deleteAction")}</DrawnMenuItem>;
  return (
    <DrawnMenu>
      {!destructiveLast && remove}
      <DrawnMenuItem>{t("designSystemSampleEdit")}</DrawnMenuItem>
      <DrawnMenuItem>{t("duplicate")}</DrawnMenuItem>
      {destructiveLast && <div className="mt-1 border-t pt-1">{remove}</div>}
    </DrawnMenu>
  );
}

function UnevenMenu() {
  const { t } = useLocale();
  return (
    <DrawnMenu>
      <p className="px-2 py-1.5 type-label">{t("designSystemSampleEdit")}</p>
      <DrawnMenuItem>
        <PencilSimpleIcon aria-hidden="true" className="size-4" />
        {t("designSystemSampleEdit")}
      </DrawnMenuItem>
      <DrawnMenuItem>{t("duplicate")}</DrawnMenuItem>
    </DrawnMenu>
  );
}

export const DROPDOWN_MENU_DOC: ComponentDoc = {
  purpose: "dsDocDropdownMenuPurpose",
  usage: "dsDocDropdownMenuUsage",
  accessibility: "dsDocDropdownMenuA11y",
  preview: (
    <Preview>
      <MenuDemo />
    </Preview>
  ),
  variants: (
    <Preview>
      <MenuChoicesDemo />
    </Preview>
  ),
  props: [
    ...OPEN_PROPS,
    prop("modal", "boolean", "dsPropDropdownMenuModal", "true"),
    booleanProp("DropdownMenuTrigger asChild", "dsPropOverlayTriggerAsChild"),
    prop(
      "DropdownMenuContent align",
      '"start" | "center" | "end"',
      "dsPropPopoverAlign",
      '"center"',
    ),
    prop("DropdownMenuContent sideOffset", "number", "dsPropPopoverOffset", "4"),
    prop(
      "DropdownMenuContent onCloseAutoFocus",
      "(event: Event) => void",
      "dsPropOverlayCloseFocus",
    ),
    prop(
      "DropdownMenuItem variant",
      '"default" | "destructive"',
      "dsPropDropdownMenuVariant",
      '"default"',
    ),
    prop("DropdownMenuItem onSelect", "(event: Event) => void", "dsPropDropdownMenuSelect"),
    booleanProp("DropdownMenuItem disabled", "dsPropDropdownMenuDisabled"),
    booleanProp("DropdownMenuItem inset", "dsPropDropdownMenuInset"),
    booleanProp("DropdownMenuLabel inset", "dsPropDropdownMenuInset"),
    prop("DropdownMenuCheckboxItem checked", "boolean", "dsPropDropdownMenuChecked"),
    prop(
      "DropdownMenuCheckboxItem onCheckedChange",
      "(checked: boolean) => void",
      "dsPropDropdownMenuCheckedChange",
    ),
    prop("DropdownMenuRadioGroup value", "string", "dsPropDropdownMenuRadioValue"),
    prop(
      "DropdownMenuRadioGroup onValueChange",
      "(value: string) => void",
      "dsPropDropdownMenuRadioChange",
    ),
    requiredProp("DropdownMenuRadioItem value", "string", "dsPropDropdownMenuRadioItem"),
    booleanProp("DropdownMenuSubTrigger inset", "dsPropDropdownMenuInset"),
    prop(
      "DropdownMenuSubTrigger indicatorDirection",
      '"left" | "right"',
      "dsPropDropdownMenuIndicator",
      '"right"',
    ),
  ],
  guidelines: [
    {
      do: { text: "dsDocDropdownMenuDo1", demo: <MenuSample destructiveLast /> },
      dont: { text: "dsDocDropdownMenuDont1", demo: <MenuSample destructiveLast={false} /> },
    },
    {
      rule: "dsRuleMenuEven",
      why: "dsRuleMenuEvenWhy",
      do: { text: "dsRuleMenuEvenDo", demo: <MenuSample destructiveLast /> },
      dont: { text: "dsRuleMenuEvenDont", demo: <UnevenMenu /> },
    },
  ],
  related: ["more-menu", "split-button", "row-actions", "popover", "icon-button", "select"],
};

const PAGES = ["schedule", "rooms", "certificates"] as const satisfies readonly MessageKey[];

function SearchResults({ onChoose }: { onChoose: (label: string) => void }) {
  const { t } = useLocale();
  return (
    <CommandList>
      <CommandEmpty>{t("noResultsLabel")}</CommandEmpty>
      <CommandGroup heading={t("designSystemSamplePeople")}>
        {SAMPLE_PEOPLE.slice(0, 4).map((person) => (
          <CommandItem key={person.id} onSelect={() => onChoose(person.name)}>
            {person.name}
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading={t("designSystemSamplePages")}>
        {PAGES.map((page) => (
          <CommandItem key={page} onSelect={() => onChoose(t(page))}>
            {t(page)}
          </CommandItem>
        ))}
      </CommandGroup>
    </CommandList>
  );
}

function CommandDemo() {
  const { t } = useLocale();
  const [chosen, setChosen] = useState("");
  return (
    <div className="w-full max-w-xs space-y-2">
      <Command label={t("designSystemSampleQuickSearch")} className="rounded-overlay border">
        <CommandInput placeholder={t("designSystemSampleQuickSearch")} />
        <SearchResults onChoose={setChosen} />
      </Command>
      <p role="status" className="min-h-5 text-sm">
        {chosen && `${t("designSystemSampleChosen")}: ${chosen}`}
      </p>
    </div>
  );
}

function CommandDialogDemo() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("designSystemSampleQuickSearch")}
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={t("designSystemSampleQuickSearch")}
        description={t("designSystemSampleQuickSearchHelp")}
      >
        <CommandInput placeholder={t("designSystemSampleQuickSearch")} />
        <SearchResults
          onChoose={(label) => {
            setOpen(false);
            toast.info(label);
          }}
        />
      </CommandDialog>
    </>
  );
}

function GroupHeading({ children }: { children: string }) {
  return <p className="px-2 py-1.5 type-label text-muted-foreground">{children}</p>;
}

function CommandSample({ grouped }: { grouped: boolean }) {
  const { t } = useLocale();
  return grouped ? (
    <DrawnMenu>
      <GroupHeading>{t("designSystemSamplePeople")}</GroupHeading>
      <DrawnMenuItem>{SAMPLE_PEOPLE[0].name}</DrawnMenuItem>
      <GroupHeading>{t("designSystemSamplePages")}</GroupHeading>
      <DrawnMenuItem>{t("schedule")}</DrawnMenuItem>
    </DrawnMenu>
  ) : (
    <DrawnMenu>
      <p className="border-b px-2 py-2 text-sm text-muted-foreground">
        {t("designSystemSampleQuickSearch")}
      </p>
      {["XS", "S", "M", "L", "XL"].map((size) => (
        <DrawnMenuItem key={size}>{size}</DrawnMenuItem>
      ))}
    </DrawnMenu>
  );
}

export const COMMAND_DOC: ComponentDoc = {
  purpose: "dsDocCommandPurpose",
  usage: "dsDocCommandUsage",
  accessibility: "dsDocCommandA11y",
  preview: (
    <Preview>
      <CommandDemo />
    </Preview>
  ),
  variants: (
    <Preview>
      <CommandDialogDemo />
    </Preview>
  ),
  props: [
    prop("label", "string", "dsPropCommandLabel"),
    prop("filter", "(value, search, keywords) => number", "dsPropCommandFilter"),
    prop("CommandInput placeholder", "string", "dsPropCommandPlaceholder"),
    prop("CommandGroup heading", "ReactNode", "dsPropCommandHeading"),
    prop("CommandItem value", "string", "dsPropCommandValue"),
    prop("CommandItem keywords", "string[]", "dsPropCommandKeywords"),
    booleanProp("CommandItem disabled", "dsPropDropdownMenuDisabled"),
    prop("CommandItem onSelect", "(value: string) => void", "dsPropCommandSelect"),
    requiredProp("CommandDialog title", "string", "dsPropCommandDialogTitle"),
    requiredProp("CommandDialog description", "string", "dsPropCommandDialogDescription"),
    prop("CommandDialog showCloseButton", "boolean", "dsPropSheetCloseButton", "true"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCommandDo1", demo: <CommandSample grouped /> },
      dont: { text: "dsDocCommandDont1", demo: <CommandSample grouped={false} /> },
    },
  ],
  related: ["search-field", "select", "entity-combobox", "shortcut-hint"],
};

const QUESTIONS = [
  { id: "setup", question: "designSystemSampleQuestion1", answer: "designSystemSampleAnswer1" },
  { id: "power", question: "designSystemSampleQuestion2", answer: "designSystemSampleAnswer2" },
] as const satisfies readonly { id: string; question: MessageKey; answer: MessageKey }[];

function Questions() {
  const { t } = useLocale();
  return QUESTIONS.map((item) => (
    <AccordionItem key={item.id} value={item.id}>
      <AccordionTrigger>{t(item.question)}</AccordionTrigger>
      <AccordionContent>{t(item.answer)}</AccordionContent>
    </AccordionItem>
  ));
}

function SingleAccordion({ collapsible = true }: { collapsible?: boolean }) {
  return (
    <Accordion
      type="single"
      collapsible={collapsible}
      defaultValue="setup"
      className="w-full max-w-md"
    >
      <Questions />
    </Accordion>
  );
}

function MultipleAccordion() {
  return (
    <Accordion type="multiple" defaultValue={["setup", "power"]} className="w-full max-w-md">
      <Questions />
    </Accordion>
  );
}

function AccordionSample({ required }: { required: boolean }) {
  const { t } = useLocale();
  return (
    <div inert className="w-full max-w-xs">
      <Accordion type="single" collapsible defaultValue={required ? undefined : "setup"}>
        <AccordionItem value="setup">
          <AccordionTrigger>
            {t(required ? "designSystemSampleMoreShort" : "designSystemSampleQuestion1")}
          </AccordionTrigger>
          <AccordionContent>{t("designSystemSampleAnswer1")}</AccordionContent>
        </AccordionItem>
      </Accordion>
      {required && (
        <p className="text-sm text-destructive">
          {t("email")}: {t("designSystemSampleError")}
        </p>
      )}
    </div>
  );
}

export const DISCLOSURE_DOC: ComponentDoc = {
  purpose: "dsDocDisclosurePurpose",
  usage: "dsDocDisclosureUsage",
  accessibility: "dsDocDisclosureA11y",
  preview: (
    <Preview>
      <SingleAccordion />
    </Preview>
  ),
  variants: (
    <Preview>
      <MultipleAccordion />
    </Preview>
  ),
  props: [
    requiredProp("type", '"single" | "multiple"', "dsPropAccordionType"),
    booleanProp("collapsible", "dsPropAccordionCollapsible"),
    prop("value", "string | string[]", "dsPropAccordionValue"),
    prop("defaultValue", "string | string[]", "dsPropAccordionDefaultValue"),
    prop("onValueChange", "(value: string | string[]) => void", "dsPropAccordionValueChange"),
    requiredProp("AccordionItem value", "string", "dsPropAccordionItemValue"),
    booleanProp("AccordionItem disabled", "dsPropAccordionItemDisabled"),
  ],
  guidelines: [
    {
      do: { text: "dsDocDisclosureDo1", demo: <AccordionSample required={false} /> },
      dont: { text: "dsDocDisclosureDont1", demo: <AccordionSample required /> },
    },
  ],
  related: ["collapsible", "page-section", "plain-button"],
};
