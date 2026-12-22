"use client";

import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { MultilingualInput } from "@/components/common/questionnaire-builder";
import { SaveStatus } from "@/components/common/save-status";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import {
  type VersionHistoryEntry,
  VersionHistoryPanel,
} from "@/components/common/version-history-panel";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";

const NOOP = () => {};

function PageHeaderSlots() {
  return (
    <div className="space-y-6">
      <MatrixRow label="title, count, description">
        <div className="w-full">
          <PageHeader
            headingLevel={2}
            reserveNavigation={false}
            title="People"
            count={18}
            description="Accounts that can sign in to this event."
            primaryAction={<Button>{"Invite"}</Button>}
          />
        </div>
      </MatrixRow>
      <MatrixRow label="leading, state, meta">
        <div className="w-full">
          <PageHeader
            headingLevel={2}
            reserveNavigation={false}
            leading={
              <Avatar className="size-10">
                <AvatarFallback>{"AL"}</AvatarFallback>
              </Avatar>
            }
            title="Ada Lovelace"
            state={<StatusBadge tone="success">{"Confirmed"}</StatusBadge>}
            meta={<span className="text-muted-foreground text-sm">{"ada@example.com"}</span>}
            secondaryActions={<Button variant="outline">{"Edit"}</Button>}
            primaryAction={<Button>{"Message"}</Button>}
          />
        </div>
      </MatrixRow>
      <MatrixRow label="tabTitle, narrowTitle, mobileAction, nav">
        <div className="w-full">
          <PageHeader
            headingLevel={2}
            reserveNavigation={false}
            title="Event settings"
            tabTitle="General"
            narrowTitle="General"
            mobileAction={<Button variant="ghost">{"Save"}</Button>}
            nav={
              <UnderlineNav
                label="Settings"
                items={[
                  { label: "General", href: "#general", current: true },
                  { label: "Venue", href: "#venue", current: false },
                ]}
              />
            }
          />
        </div>
      </MatrixRow>
    </div>
  );
}

export const PAGE_HEADER_DOC: ComponentDoc = {
  purpose: "dsDocPageHeaderPurpose",
  accessibility: "dsDocPageHeaderA11y",
  preview: (
    <Preview className="block">
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title="People"
        count={18}
        primaryAction={<Button>{"Invite"}</Button>}
      />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <PageHeaderSlots />
    </Preview>
  ),
  props: [
    { name: "title", type: "string", description: "dsPropPageHeaderTitle", required: true },
    { name: "tabTitle", type: "string", description: "dsPropPageHeaderTabTitle" },
    { name: "narrowTitle", type: "string", description: "dsPropPageHeaderNarrowTitle" },
    { name: "count", type: "number", description: "dsPropPageHeaderCount" },
    { name: "leading / context", type: "ReactNode", description: "dsPropPageHeaderLeading" },
    { name: "state / titleState / meta", type: "ReactNode", description: "dsPropPageHeaderState" },
    { name: "aside", type: "ReactNode", description: "dsPropPageHeaderAside" },
    { name: "description", type: "string", description: "dsPropPageHeaderDescription" },
    {
      name: "primaryAction / secondaryActions",
      type: "ReactNode",
      description: "dsPropPageHeaderActions",
    },
    { name: "mobileAction", type: "ReactNode", description: "dsPropPageHeaderMobileAction" },
    { name: "nav", type: "ReactNode", description: "dsPropPageHeaderNav" },
    { name: "headingLevel", type: "1 | 2", default: "1", description: "dsPropPageHeaderLevel" },
    {
      name: "reserveNavigation",
      type: "boolean",
      default: "true",
      description: "dsPropPageHeaderReserve",
    },
  ],
  related: ["underline-nav", "page-layout", "count-chip"],
};

function ListToolbarDemo({ selected = 0, feedback }: { selected?: number; feedback?: boolean }) {
  const [query, setQuery] = useState("");
  return (
    <ListToolbar
      search={{ label: "Search", value: query, onValueChange: setQuery }}
      actions={<Button>{"Invite"}</Button>}
      scope={
        <Button variant="outline" aria-pressed>
          {"Table"}
        </Button>
      }
      selection={
        selected > 0
          ? {
              count: selected,
              actions: <Button variant="outline">{"Export"}</Button>,
              onClear: NOOP,
            }
          : undefined
      }
      feedback={
        feedback ? <ContextualError message="Could not load people." onRetry={NOOP} /> : undefined
      }
    />
  );
}

export const LIST_TOOLBAR_DOC: ComponentDoc = {
  purpose: "dsDocListToolbarPurpose",
  accessibility: "dsDocListToolbarA11y",
  preview: (
    <Preview className="block">
      <div className="w-full">
        <ListToolbarDemo />
      </div>
    </Preview>
  ),
  variants: (
    <div className="w-full space-y-4">
      <MatrixRow label="selection">
        <div className="w-full">
          <ListToolbarDemo selected={3} />
        </div>
      </MatrixRow>
      <MatrixRow label="feedback">
        <div className="w-full">
          <ListToolbarDemo feedback />
        </div>
      </MatrixRow>
    </div>
  ),
  props: [
    {
      name: "search",
      type: "SearchFieldProps",
      description: "dsPropListToolbarSearch",
      required: true,
    },
    { name: "filters", type: "FilterDefinition[]", description: "dsPropListToolbarFilters" },
    {
      name: "actions / actionsBeforeFilters",
      type: "ReactNode / boolean",
      description: "dsPropListToolbarActions",
    },
    { name: "scope / scopeSelector", type: "ReactNode", description: "dsPropListToolbarScope" },
    { name: "selection", type: "ListSelection", description: "dsPropListToolbarSelection" },
    { name: "feedback", type: "ReactNode", description: "dsPropListToolbarFeedback" },
    {
      name: "scrollFilterChips",
      type: "boolean",
      default: "false",
      description: "dsPropListToolbarScroll",
    },
  ],
  related: ["page-toolbar", "filter-menu", "segmented-control", "search-field"],
};

function ContextualErrorDemo() {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="w-full max-w-md space-y-3">
      <ContextualError message="Could not load people." />
      <ContextualError message="Could not load people." onRetry={NOOP} />
      <ContextualError
        message="Could not load people."
        onRetry={() => setRetrying((value) => !value)}
        retrying={retrying}
      />
    </div>
  );
}

export const CONTEXTUAL_ERROR_DOC: ComponentDoc = {
  purpose: "dsDocContextualErrorPurpose",
  accessibility: "dsDocContextualErrorA11y",
  preview: (
    <Preview className="block">
      <ContextualErrorDemo />
    </Preview>
  ),
  props: [
    {
      name: "message",
      type: "string",
      description: "dsPropContextualErrorMessage",
      required: true,
    },
    { name: "onRetry", type: "() => void", description: "dsPropContextualErrorRetry" },
    {
      name: "retrying",
      type: "boolean",
      default: "false",
      description: "dsPropContextualErrorRetrying",
    },
  ],
  related: ["alert", "stale-data-notice", "toast"],
};

function LoadFailureDemo() {
  const { t } = useLocale();
  return <LoadFailure title={t("couldNotLoadPeople")} error={t("")} onRetry={NOOP} />;
}

export const LOAD_FAILURE_DOC: ComponentDoc = {
  purpose: "dsDocLoadFailurePurpose",
  accessibility: "dsDocContextualErrorA11y",
  preview: (
    <Preview className="block">
      <LoadFailureDemo />
    </Preview>
  ),
  props: [
    { name: "title", type: "string", description: "dsPropLoadFailureTitle", required: true },
    { name: "error", type: "unknown", description: "dsPropLoadFailureError" },
    { name: "onRetry", type: "() => void", description: "dsPropContextualErrorRetry" },
    {
      name: "retrying",
      type: "boolean",
      default: "false",
      description: "dsPropContextualErrorRetrying",
    },
  ],
  related: ["contextual-error", "empty-state"],
};

const SAVE_STATES: readonly SaveState[] = ["saved", "saving", "unsaved", "error"];

function SaveStatusStates() {
  return (
    <div className="w-full space-y-3">
      {SAVE_STATES.map((state) => (
        <MatrixRow key={state} label={state}>
          <SaveStatus key={`icon-${state}`} state={state} />
          <SaveStatus key={`bare-${state}`} state={state} showIcon={false} />
        </MatrixRow>
      ))}
    </div>
  );
}

export const SAVE_STATUS_DOC: ComponentDoc = {
  purpose: "dsDocSaveStatusPurpose",
  accessibility: "dsDocSaveStatusA11y",
  preview: (
    <Preview>
      <SaveStatus state="unsaved" />
    </Preview>
  ),
  states: (
    <Preview className="block">
      <SaveStatusStates />
    </Preview>
  ),
  props: [
    {
      name: "state",
      type: '"saved" | "saving" | "unsaved" | "error"',
      description: "dsPropSaveStatusState",
      required: true,
    },
    { name: "showIcon", type: "boolean", default: "true", description: "dsPropSaveStatusIcon" },
  ],
  related: ["spinner", "stale-data-notice"],
};

const LOGO =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='32'%3E%3Crect width='80' height='32' rx='6' fill='%23334155'/%3E%3Ctext x='40' y='21' fill='white' font-size='14' text-anchor='middle' font-family='sans-serif'%3EACME%3C/text%3E%3C/svg%3E";
const BROKEN_LOGO = "https://invalid.example/missing-logo.svg";

export const SPONSOR_LOGO_DOC: ComponentDoc = {
  purpose: "dsDocSponsorLogoPurpose",
  accessibility: "dsDocSponsorLogoA11y",
  preview: (
    <Preview>
      <SponsorLogo logoUrl={LOGO} alt="Acme" className="h-8" />
      <SponsorLogo logoUrl={LOGO} logoNegativeUrl={LOGO} alt="Acme" className="h-8" inset={false} />
      <SponsorLogo
        logoUrl={BROKEN_LOGO}
        alt="Acme"
        className="h-8"
        fallback={<span className="text-sm font-medium">{"Acme"}</span>}
      />
    </Preview>
  ),
  props: [
    { name: "logoUrl", type: "string", description: "dsPropSponsorLogoUrl", required: true },
    { name: "logoNegativeUrl", type: "string | null", description: "dsPropSponsorLogoNegative" },
    { name: "alt", type: "string", description: "dsPropSponsorLogoAlt", required: true },
    { name: "fallback", type: "ReactNode", description: "dsPropSponsorLogoFallback" },
    { name: "inset", type: "boolean", default: "true", description: "dsPropSponsorLogoInset" },
  ],
  related: ["company-mark"],
};

export const LABEL_DOC: ComponentDoc = {
  purpose: "dsDocLabelPurpose",
  accessibility: "dsDocLabelA11y",
  preview: (
    <Preview>
      <div className="space-y-2">
        <Label htmlFor="ds-label-sample">{"Email"}</Label>
        <input
          id="ds-label-sample"
          className="block rounded-control border bg-background px-3 py-1.5 text-sm"
          readOnly
        />
      </div>
    </Preview>
  ),
  props: [
    { name: "htmlFor", type: "string", description: "dsPropLabelHtmlfor" },
    { name: "children", type: "ReactNode", description: "dsPropChildren" },
  ],
  related: ["input", "form-rows", "form"],
};

export const SEPARATOR_DOC: ComponentDoc = {
  purpose: "dsDocSeparatorPurpose",
  accessibility: "dsDocSeparatorA11y",
  preview: (
    <Preview className="block">
      <div className="flex h-8 items-center gap-3 text-sm">
        {"One"}
        <Separator orientation="vertical" />
        {"Two"}
      </div>
      <Separator className="my-3" />
      <p className="text-sm">{"Below"}</p>
    </Preview>
  ),
  props: [
    {
      name: "orientation",
      type: '"horizontal" | "vertical"',
      default: '"horizontal"',
      description: "dsPropSeparatorOrientation",
    },
    {
      name: "decorative",
      type: "boolean",
      default: "true",
      description: "dsPropSeparatorDecorative",
    },
  ],
  related: ["surface", "page-section"],
};

function TabsDemo() {
  const [view, setView] = useState("one");
  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <UnderlineNav
        label="Views"
        value={view}
        onValueChange={setView}
        items={[
          { value: "one", label: "One" },
          { value: "two", label: "Two", count: 4 },
        ]}
      />
      <TabsContent value="one">
        <p className="text-sm">{"First panel"}</p>
      </TabsContent>
      <TabsContent value="two">
        <p className="text-sm">{"Second panel"}</p>
      </TabsContent>
    </Tabs>
  );
}

export const TABS_DOC: ComponentDoc = {
  purpose: "dsDocTabsPurpose",
  accessibility: "dsDocTabsA11y",
  preview: (
    <Preview className="block">
      <TabsDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onValueChange",
      type: "string",
      description: "dsPropTabsValue",
    },
    {
      name: "TabsContent value",
      type: "string",
      description: "dsPropTabsContent",
      required: true,
    },
  ],
  related: ["underline-nav", "segmented-control"],
};

function CollapsibleDemo() {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="w-full max-w-sm space-y-2">
      <CollapsibleTrigger asChild>
        <Button variant="outline" aria-expanded={open}>
          {open ? "Hide details" : "Show details"}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="text-sm">{"Extra detail that most people do not need."}</p>
      </CollapsibleContent>
    </Collapsible>
  );
}

export const COLLAPSIBLE_DOC: ComponentDoc = {
  purpose: "dsDocCollapsiblePurpose",
  accessibility: "dsDocCollapsibleA11y",
  preview: (
    <Preview>
      <CollapsibleDemo />
    </Preview>
  ),
  props: [
    { name: "open / onOpenChange", type: "boolean", description: "dsPropCollapsibleOpen" },
    {
      name: "CollapsibleTrigger asChild",
      type: "ReactElement",
      description: "dsPropCollapsibleTrigger",
    },
  ],
  related: ["disclosure"],
};

export const AVATAR_DOC: ComponentDoc = {
  purpose: "dsDocAvatarPurpose",
  accessibility: "dsDocAvatarA11y",
  preview: (
    <Preview>
      {(["sm", "default", "lg"] as const).map((size) => (
        <Avatar key={size} size={size}>
          <AvatarFallback>{"AB"}</AvatarFallback>
        </Avatar>
      ))}
      <Avatar>
        <AvatarImage src="https://invalid.example/missing.png" alt="" />
        <AvatarFallback>{"AB"}</AvatarFallback>
      </Avatar>
    </Preview>
  ),
  props: [
    {
      name: "size",
      type: '"sm" | "default" | "lg"',
      default: '"default"',
      description: "dsPropAvatarSize",
    },
    { name: "AvatarFallback", type: "ReactNode", description: "dsPropAvatarFallback" },
  ],
  related: ["user-avatar", "company-mark"],
};

const PEOPLE: UserOption[] = [
  { id: 1, email: "ada@example.com", name: "Ada", surname: "Lovelace" },
  { id: 2, email: "grace@example.com", name: "Grace", surname: "Hopper" },
  { id: 3, email: "alan@example.com", name: "Alan", surname: "Turing" },
];

function UserPickerDemo() {
  const [value, setValue] = useState("");
  return (
    <div className="w-full max-w-sm">
      <UserPicker
        value={value}
        onChange={setValue}
        aria-labelledby="ds-user-picker"
        search={async (query) =>
          PEOPLE.filter((person) =>
            `${person.name} ${person.surname} ${person.email}`
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
        }
      />
    </div>
  );
}

export const USER_PICKER_DOC: ComponentDoc = {
  purpose: "dsDocUserPickerPurpose",
  accessibility: "dsDocUserPickerA11y",
  preview: (
    <Preview>
      <UserPickerDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropUserPickerValue",
      required: true,
    },
    {
      name: "search",
      type: "(query: string) => Promise<UserOption[]>",
      description: "dsPropUserPickerSearch",
      required: true,
    },
    { name: "minQueryLength", type: "number", default: "0", description: "dsPropUserPickerMin" },
  ],
  related: ["entity-combobox", "multi-select"],
};

const ENTERPRISES = [
  { id: 1, name: "Acme" },
  { id: 2, name: "Globex" },
  { id: 3, name: "Initech" },
];

function EntityComboboxDemo() {
  const [value, setValue] = useState("");
  return (
    <div className="w-full max-w-sm">
      <EntityCombobox
        options={ENTERPRISES}
        value={value}
        onChange={setValue}
        getId={(option) => option.id}
        getLabel={(option) => option.name}
        aria-labelledby="ds-entity-combobox"
      />
    </div>
  );
}

export const ENTITY_COMBOBOX_DOC: ComponentDoc = {
  purpose: "dsDocEntityComboboxPurpose",
  accessibility: "dsDocEntityComboboxA11y",
  preview: (
    <Preview>
      <EntityComboboxDemo />
    </Preview>
  ),
  props: [
    { name: "options", type: "T[]", description: "dsPropEntityComboboxOptions", required: true },
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropEntityComboboxValue",
      required: true,
    },
    {
      name: "getId / getLabel",
      type: "(option: T) => string",
      description: "dsPropEntityComboboxGetters",
      required: true,
    },
  ],
  related: ["user-picker", "select"],
};

function MultilingualDemo() {
  const [value, setValue] = useState({ es: "Hola", gl: "", en: "Hello" });
  return (
    <div className="w-full max-w-sm">
      <MultilingualInput label="Title" value={value} onChange={setValue} />
    </div>
  );
}

export const MULTILINGUAL_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocMultilingualPurpose",
  accessibility: "dsDocMultilingualA11y",
  preview: (
    <Preview>
      <MultilingualDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "string", description: "dsPropMultilingualLabel", required: true },
    {
      name: "value / onChange",
      type: "I18nText",
      description: "dsPropMultilingualValue",
      required: true,
    },
    {
      name: "textarea / optional / hint",
      type: "boolean / ReactNode",
      description: "dsPropMultilingualOptions",
    },
  ],
  related: ["localized-field", "writing-language-menu"],
};

function MobileRowDemo() {
  return (
    <div className="w-full max-w-sm divide-y">
      <MobileRow title="Ada Lovelace" name="Ada Lovelace" actions={[]}>
        <span>{"Mentor"}</span>
        <span>{"Confirmed"}</span>
      </MobileRow>
      <MobileLinkRow title="Grace Hopper" onOpen={NOOP}>
        <span>{"Judge"}</span>
      </MobileLinkRow>
    </div>
  );
}

export const MOBILE_ROW_DOC: ComponentDoc = {
  purpose: "dsDocMobileRowPurpose",
  accessibility: "dsDocMobileRowA11y",
  preview: (
    <Preview>
      <MobileRowDemo />
    </Preview>
  ),
  props: [
    {
      name: "title / name",
      type: "ReactNode / string",
      description: "dsPropMobileRowTitle",
      required: true,
    },
    {
      name: "actions / control / trailing",
      type: "RowAction[] / ReactNode",
      description: "dsPropMobileRowActions",
    },
    { name: "leading", type: "ReactNode", description: "dsPropMobileRowLeading" },
    {
      name: "MobileLinkRow href / onOpen",
      type: "string / () => void",
      description: "dsPropMobileRowLink",
    },
  ],
  related: ["row-actions", "user-avatar"],
};

const HISTORY: VersionHistoryEntry[] = [
  {
    id: 2,
    title: "Updated",
    createdAt: "2027-02-12T10:00:00Z",
    author: "Ada Lovelace",
    changes: [{ field: "Title", before: "Draft", after: "Final" }],
    restorable: true,
  },
  {
    id: 1,
    title: "Created",
    createdAt: "2027-02-10T09:00:00Z",
    author: "Ada Lovelace",
    changes: [],
    initial: true,
    restorable: false,
  },
];

export const VERSION_HISTORY_DOC: ComponentDoc = {
  purpose: "dsDocVersionHistoryPurpose",
  accessibility: "dsDocVersionHistoryA11y",
  preview: (
    <Preview>
      <VersionHistoryPanel
        entries={HISTORY}
        loading={false}
        onRestore={async () => {}}
        description="The record goes back to this version."
        recordName="Sample"
        trigger={<Button variant="outline">{"History"}</Button>}
      />
    </Preview>
  ),
  props: [
    {
      name: "entries",
      type: "VersionHistoryEntry[] | null",
      description: "dsPropVersionHistoryEntries",
      required: true,
    },
    {
      name: "loading / error / onRetry",
      type: "boolean / ReactNode",
      description: "dsPropVersionHistoryLoading",
      required: true,
    },
    {
      name: "description",
      type: "string",
      description: "dsPropVersionHistoryDescription",
      required: true,
    },
    {
      name: "recordName",
      type: "string",
      description: "dsPropVersionHistoryRecordName",
      required: true,
    },
    {
      name: "restoreWarning",
      type: "string",
      description: "dsPropVersionHistoryWarning",
    },
    {
      name: "onLoadMore / loadingMore",
      type: "() => void / boolean",
      description: "dsPropVersionHistoryMore",
    },
    {
      name: "onRestore",
      type: "(entry, key) => Promise<void>",
      description: "dsPropVersionHistoryRestore",
      required: true,
    },
    {
      name: "trigger",
      type: "ReactNode",
      description: "dsPropVersionHistoryTrigger",
      required: true,
    },
  ],
  related: ["side-panel-editor", "modal"],
};
