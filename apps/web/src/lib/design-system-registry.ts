import type { MessageKey } from "@/lib/i18n";

export type DesignSystemGroup =
  | "foundations"
  | "actions"
  | "inputs"
  | "navigation"
  | "feedback"
  | "overlays"
  | "data"
  | "layout"
  | "patterns";

export interface DesignSystemEntry {
  id: string;
  group: DesignSystemGroup;
  /** Components are named by their code identifier instead. */
  label?: MessageKey;
  name?: string;
  anatomy?: MessageKey;
  /** The entry that lists it; the navigation nests it there. */
  family?: string;
  /** Other names people search for. */
  keywords?: string;
}

/** Other names people search a component by. */
const SEARCH_WORDS: Record<string, string> = {
  "auth-fields":
    "AuthEmailField AuthNameFields AuthLanguageSelect CredentialFields password email sign in",
  "avatar-stack": "speakers judges group faces overlap",
  "auth-card": "AuthForm AuthCardFooter login sign up view transition",
  "form-steps": "useFormSteps StepBack wizard progress sign up",
  "split-button": "dropdown arrow combo",
  "link-button": "navigation anchor download",
  "more-menu": "ellipsis kebab overflow dots",
  "star-button": "favourite favorite",
  "form-actions": "save submit footer",
  "disclosure-button": "expand add",
  "field-error": "validation message",
  hint: "help text description",
  "combobox-shell": "picker autocomplete",
  "radio-group": "choice card option",
  "template-field-control": "application question",
  "question-field": "judging evaluation",
  "judging-form-editor": "TryJudgingForm criteria weight score notes queue",
  "evaluations-table": "judges scores compare result total",
  "builder-row": "PrizeBuilder form editor",
  "publication-fields": "schedule visibility",
  "file-upload-field": "FileLink ProjectImagesField photo",
  "upload-button": "several files choose",
  "transfer-list": "useTransfers uploads downloads queue progress",
  "back-link": "arrow",
  "status-badge":
    "QueueStatusBadge ReviewStatusBadge VisibilityBadge PublicationCell RowStatus lozenge pill dot",
  toast: "sileo notification",
  "form-columns": "SectionProgress index long form",
  meter: "bar capacity",
  modal: "dialog",
  "alert-modal": "dialog confirm",
  "inline-confirm": "delete confirmation",
  "merge-dialog": "MergeSelectionButton duplicates library join unify",
  sheet: "drawer",
  disclosure: "collapse",
  "data-table": "list grid sort selection column",
  "kpi-strip": "figure metric statistic",
  "chart-panel": "StatsChart",
  "copy-value": "clipboard code",
  "sponsor-sheet": "company table",
  "inline-text-form": "rename",
  "time-grid": "TimeGridRows calendar planner schedule",
  "page-row": "RowList list item",
  "record-layout": "KeyFacts CountFacts detail",
  "split-view": "inbox master detail",
  "list-preview": "summary hover panel side",
  sidebar: "SidebarNavGroup navigation menu collapse",
  "live-bar": "Lane LaneSection console",
  "annotated-section": "SettingsNav settings",
  "contextual-save-bar": "unsaved changes",
};

const foundation = (id: string, label: MessageKey, keywords?: string): DesignSystemEntry => ({
  id,
  group: "foundations",
  label,
  keywords,
});
/** One family a line, its lead first: `id Name, id Name`. */
const COMPONENT_FAMILIES = {
  actions: [
    "button Button, icon-button IconButton, link-button LinkButton, link-icon-button LinkIconButton, split-button SplitButton, submit-button SubmitButton, more-menu MoreMenu, disclosure-button DisclosureButton, star-button StarButton, plain-button PlainButton, theme-toggle ThemeToggle, action-group ActionGroup",
  ],
  inputs: [
    "input Input, textarea Textarea, multilingual-input MultilingualInput, writing-language-menu WritingLanguageMenu, markdown-field MarkdownField, password-input PasswordInput, phone-input PhoneInput, search-field SearchField, auth-fields AuthPasswordField, field-action FieldAction",
    "select Select, multi-select MultiSelect, entity-combobox EntityCombobox, user-picker UserPicker, combobox-shell ComboboxShell, language-select LanguageSelect",
    "datetime-input DateTimeInput, timezone-picker TimezonePicker",
    "checkbox Checkbox",
    "radio-group RadioGroup, scale-buttons ScaleButtons, permission-state-control PermissionStateControl",
    "switch Switch",
    "file-upload-field FileUploadField, upload-button UploadButton, transfer-list TransferList",
    "form Form, label Label, field-error FieldError, hint Hint, form-rows FormRows, form-columns FormColumns, form-steps FormSteps, form-actions FormActions, draft-submit-bar DraftSubmitBar, contextual-save-bar ContextualSaveBar, publication-fields PublicationFormFields",
    "question-field QuestionField, template-field-control TemplateFieldControl, builder-row BuilderRow, judging-form-editor JudgingFormEditor",
  ],
  navigation: [
    "sidebar AppSidebar",
    "underline-nav UnderlineNav, segmented-control SegmentedControl, tabs Tabs",
    "list-toolbar ListToolbar, filter-menu FilterMenu",
    "range-pager RangePager",
  ],
  feedback: [
    "status-badge StatusBadge, count-chip CountChip, save-status SaveStatus, connection-indicator ConnectionIndicator",
    "alert Alert, contextual-error ContextualError, load-failure LoadFailure, stale-data-notice StaleDataNotice, shell-banner ShellBanner",
    "toast Toast",
    "empty-state EmptyState, outcome-panel OutcomePanel, celebration Celebration",
    "spinner Spinner, skeleton Skeleton, progress Progress, meter Meter",
  ],
  overlays: [
    "modal Modal, alert-modal AlertModal, inline-confirm InlineConfirm, merge-dialog MergeDialog",
    "sheet Sheet, side-panel-editor SidePanelEditor",
    "dropdown-menu DropdownMenu",
    "popover Popover",
    "tooltip Tooltip, info-hint InfoHint",
    "command Command, shortcut-hint ShortcutKbd",
    "disclosure Accordion, collapsible Collapsible",
  ],
  data: [
    "data-table DataTable, mobile-row MobileRow, mobile-facts MobileFacts, row-actions RowActions, table-add-row TableAddRow, evaluations-table EvaluationsTable, sponsor-sheet SponsorSheet",
    "inline-text-cell InlineTextCell, inline-select-cell InlineSelectCell, inline-text-form InlineTextForm, editable-row-actions EditableRowActions",
    "user-avatar UserAvatar, avatar-stack AvatarStack, person-cell PersonCell, avatar Avatar",
    "company-mark CompanyMark, sponsor-logo SponsorLogo",
    "kpi-strip KpiStrip, figure-list FigureList, chart-panel ChartPanel",
    "property-list PropertyList, copy-value CopyValue, qr-code QrCode",
    "markdown Markdown, expandable-text ExpandableText",
    "section-records SectionRecords, version-history VersionHistoryPanel",
    "sortable-item SortableItem",
    "time-grid TimeGrid",
  ],
  layout: [
    "page-layout PageLayout, record-layout RecordLayout, split-view SplitView, list-preview ListPreview, live-bar LiveBar",
    "page-header PageHeader, back-link BackLink",
    "page-section PageSection, page-row PageRow, annotated-section AnnotatedSection, limited-section LimitedSection",
    "surface Surface",
    "auth-card AuthCard",
  ],
} satisfies Record<Exclude<DesignSystemGroup, "foundations" | "patterns">, readonly string[]>;

const COMPONENTS = Object.entries(COMPONENT_FAMILIES).flatMap(([group, families]) =>
  families.flatMap((line): DesignSystemEntry[] => {
    const members = line.split(", ").map((member) => member.split(" "));
    const [[lead]] = members;
    return members.map(([id, name]) => ({
      id,
      group: group as DesignSystemGroup,
      name,
      family: id === lead ? undefined : lead,
      keywords: SEARCH_WORDS[id],
    }));
  }),
);
const pattern = (
  id: string,
  label: MessageKey,
  anatomy: MessageKey,
  keywords?: string,
): DesignSystemEntry => ({
  id,
  group: "patterns",
  label,
  anatomy,
  keywords,
});

export const DESIGN_SYSTEM_ENTRIES: readonly DesignSystemEntry[] = [
  foundation("principles", "designSystemFoundationPrinciples"),
  foundation("writing", "designSystemFoundationWriting", "copy words vocabulary terms"),
  foundation("colour", "designSystemFoundationColour", "color"),
  foundation("spacing", "designSystemFoundationSpacing"),
  foundation("radius", "designSystemFoundationRadius"),
  foundation("shadow", "designSystemFoundationShadow"),
  foundation("z-index", "designSystemFoundationZIndex"),
  foundation("typography", "designSystemFoundationTypography"),
  foundation("opacity", "designSystemFoundationOpacity"),
  foundation("motion", "designSystemFoundationMotion"),
  foundation("icons", "designSystemFoundationIcons", "phosphor glyph"),
  foundation("illustrations", "designSystemFoundationArt"),
  ...COMPONENTS,
  pattern("index", "designSystemViewIndex", "designSystemAnatomyIndex"),
  pattern("short-index", "designSystemViewShortIndex", "designSystemAnatomyShortIndex"),
  pattern("record", "designSystemViewRecord", "designSystemAnatomyRecord"),
  pattern("inbox", "designSystemViewInbox", "designSystemAnatomyInbox"),
  pattern("settings", "designSystemViewSettings", "designSystemAnatomySettings"),
  pattern("dashboard", "designSystemViewDashboard", "designSystemAnatomyDashboard"),
  pattern("console", "designSystemViewConsole", "designSystemAnatomyConsole"),
  pattern("planner", "designSystemViewPlanner", "designSystemAnatomyPlanner"),
  pattern("auth", "designSystemViewAuth", "designSystemAnatomyAuth"),
  pattern(
    "messages",
    "designSystemViewMessages",
    "designSystemAnatomyMessages",
    "notification error warning banner feedback",
  ),
];

export const DESIGN_SYSTEM_GROUPS: readonly { id: DesignSystemGroup; title: MessageKey }[] = [
  { id: "foundations", title: "designSystemGroupFoundations" },
  { id: "actions", title: "designSystemGroupActions" },
  { id: "inputs", title: "designSystemGroupInputs" },
  { id: "navigation", title: "designSystemGroupNavigation" },
  { id: "feedback", title: "designSystemGroupFeedback" },
  { id: "overlays", title: "designSystemGroupOverlays" },
  { id: "data", title: "designSystemGroupData" },
  { id: "layout", title: "designSystemGroupLayout" },
  { id: "patterns", title: "designSystemGroupPatterns" },
];

export const DEFAULT_ENTRY = "principles";

/** The lead and its members, or nothing when the entry stands alone. */
export const familyOf = (entry: DesignSystemEntry) => {
  const lead = entry.family ?? entry.id;
  const members = DESIGN_SYSTEM_ENTRIES.filter((other) => other.family === lead);
  return members.length > 0
    ? DESIGN_SYSTEM_ENTRIES.filter((other) => other.id === lead).concat(members)
    : [];
};
