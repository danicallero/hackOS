"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Command,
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, Preview } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

function SheetDemo() {
  const { t } = useLocale();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">{t("designSystemSampleOpen")}</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t("designSystemSampleProperties")}</SheetTitle>
          <SheetDescription className="sr-only">
            {t("designSystemSampleProperties")}
          </SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  );
}

export const SHEET_DOC: ComponentDoc = {
  purpose: "dsDocSheetPurpose",
  usage: "dsDocSheetUsage",
  accessibility: "dsDocSheetA11y",
  preview: (
    <Preview>
      <SheetDemo />
    </Preview>
  ),
  props: [
    {
      name: "SheetContent side",
      type: '"left" | "right"',
      default: '"right"',
      description: "dsPropSheetSide",
    },
    { name: "SheetTitle", type: "component", description: "dsPropDialogTitle", required: true },
  ],
  related: ["side-panel-editor", "modal"],
};

function PopoverDemo() {
  const { t } = useLocale();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">{t("designSystemSampleProperties")}</Button>
      </PopoverTrigger>
      <PopoverContent className="w-64">{t("designSystemSampleInfoBody")}</PopoverContent>
    </Popover>
  );
}

export const POPOVER_DOC: ComponentDoc = {
  purpose: "dsDocPopoverPurpose",
  usage: "dsDocPopoverUsage",
  accessibility: "dsDocPopoverA11y",
  preview: (
    <Preview>
      <PopoverDemo />
    </Preview>
  ),
  props: [
    {
      name: "PopoverContent align",
      type: '"start" | "center" | "end"',
      default: '"center"',
      description: "dsPropPopoverAlign",
    },
    {
      name: "PopoverContent sideOffset",
      type: "number",
      default: "4",
      description: "dsPropPopoverOffset",
    },
  ],
  guidelines: [{ do: { text: "dsDocPopoverDo1" }, dont: { text: "dsDocPopoverDont1" } }],
  related: ["dropdown-menu", "info-hint", "tooltip"],
};

function MenuDemo() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="outline" label={t("designSystemSampleMore")}>
          <DotsThreeIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem>{t("designSystemSampleEdit")}</DropdownMenuItem>
        <DropdownMenuItem>{t("designSystemSampleResolve")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">{t("deleteAction")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuChoicesDemo() {
  const [shown, setShown] = useState(true);
  const [sort, setSort] = useState("name");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">{"View"}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuCheckboxItem checked={shown} onCheckedChange={setShown}>
          {"Show confirmed"}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{"Sort by"}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={setSort}>
          <DropdownMenuRadioItem value="name">{"Name"}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="date">{"Date"}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
    {
      name: "DropdownMenuItem variant",
      type: '"default" | "destructive"',
      default: '"default"',
      description: "dsPropDropdownMenuVariant",
    },
    {
      name: "DropdownMenuContent align",
      type: '"start" | "center" | "end"',
      description: "dsPropPopoverAlign",
    },
    { name: "DropdownMenuSub", type: "component", description: "dsPropDropdownMenuSub" },
    {
      name: "DropdownMenuCheckboxItem / DropdownMenuRadioGroup",
      type: "checked / value",
      description: "dsPropDropdownMenuChoices",
    },
  ],
  guidelines: [{ do: { text: "dsDocDropdownMenuDo1" }, dont: { text: "dsDocDropdownMenuDont1" } }],
  related: ["popover", "icon-button", "select"],
};

function CommandDemo() {
  const { t } = useLocale();
  return (
    <Command className="max-w-xs rounded-overlay border">
      <CommandInput placeholder={t("designSystemSampleSearch")} />
      <CommandList>
        <CommandEmpty>{t("noResultsLabel")}</CommandEmpty>
        <CommandGroup heading={t("designSystemSamplePeople")}>
          {SAMPLE_PEOPLE.slice(0, 4).map((person) => (
            <CommandItem key={person.id}>{person.name}</CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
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
  props: [
    { name: "CommandInput placeholder", type: "string", description: "dsPropCommandPlaceholder" },
    { name: "CommandGroup heading", type: "string", description: "dsPropCommandHeading" },
    { name: "CommandItem onSelect", type: "() => void", description: "dsPropCommandSelect" },
  ],
  related: ["search-field", "select", "shortcut-hint"],
};

function DisclosureDemo() {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md space-y-4">
      <Accordion type="single" collapsible>
        <AccordionItem value="one">
          <AccordionTrigger>{t("designSystemSampleProperties")}</AccordionTrigger>
          <AccordionContent>{t("designSystemSampleInfoBody")}</AccordionContent>
        </AccordionItem>
        <AccordionItem value="two">
          <AccordionTrigger>{t("designSystemSampleOverview")}</AccordionTrigger>
          <AccordionContent>{t("designSystemSampleInfoBody")}</AccordionContent>
        </AccordionItem>
      </Accordion>
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="ghost">{t("designSystemSampleTeam")}</Button>
        </CollapsibleTrigger>
        <CollapsibleContent>{t("designSystemSampleInfoBody")}</CollapsibleContent>
      </Collapsible>
    </div>
  );
}

export const DISCLOSURE_DOC: ComponentDoc = {
  purpose: "dsDocDisclosurePurpose",
  usage: "dsDocDisclosureUsage",
  accessibility: "dsDocDisclosureA11y",
  preview: (
    <Preview className="block">
      <DisclosureDemo />
    </Preview>
  ),
  props: [
    {
      name: "Accordion type",
      type: '"single" | "multiple"',
      description: "dsPropAccordionType",
      required: true,
    },
    {
      name: "collapsible",
      type: "boolean",
      default: "false",
      description: "dsPropAccordionCollapsible",
    },
    {
      name: "Collapsible open / onOpenChange",
      type: "boolean",
      description: "dsPropCollapsibleOpen",
    },
  ],
  related: ["page-section", "surface"],
};
