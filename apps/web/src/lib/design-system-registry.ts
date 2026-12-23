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
  "combobox-shell": "picker autocomplete",
  "radio-group": "choice card option",
  "template-field-control": "application question",
  "question-field": "judging evaluation",
  "builder-row": "JudgingPanelBuilder PrizeBuilder form editor",
  "publication-fields": "schedule visibility",
  "file-upload-field": "FileLink ProjectImagesField photo",
  "back-link": "arrow",
  "status-badge":
    "QueueStatusBadge ReviewStatusBadge VisibilityBadge PublicationCell RowStatus lozenge pill dot",
  toast: "sileo notification",
  "form-columns": "SectionProgress index long form",
  meter: "bar capacity",
  modal: "dialog",
  "alert-modal": "dialog confirm",
  "inline-confirm": "delete confirmation",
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
const component = (
  group: Exclude<DesignSystemGroup, "foundations" | "patterns">,
  id: string,
  name: string,
  family?: string,
): DesignSystemEntry => ({ id, group, name, family, keywords: SEARCH_WORDS[id] });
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
  component("actions", "button", "Button"),
  component("actions", "icon-button", "IconButton", "button"),
  component("actions", "link-button", "LinkButton", "button"),
  component("actions", "link-icon-button", "LinkIconButton", "button"),
  component("actions", "split-button", "SplitButton", "button"),
  component("actions", "submit-button", "SubmitButton", "button"),
  component("actions", "more-menu", "MoreMenu", "button"),
  component("actions", "disclosure-button", "DisclosureButton", "button"),
  component("actions", "star-button", "StarButton", "button"),
  component("actions", "plain-button", "PlainButton", "button"),
  component("actions", "theme-toggle", "ThemeToggle", "button"),
  component("actions", "action-group", "ActionGroup", "button"),
  component("inputs", "input", "Input"),
  component("inputs", "textarea", "Textarea", "input"),
  component("inputs", "multilingual-input", "MultilingualInput", "input"),
  component("inputs", "writing-language-menu", "WritingLanguageMenu", "input"),
  component("inputs", "markdown-field", "MarkdownField", "input"),
  component("inputs", "password-input", "PasswordInput", "input"),
  component("inputs", "phone-input", "PhoneInput", "input"),
  component("inputs", "search-field", "SearchField", "input"),
  component("inputs", "auth-fields", "AuthPasswordField", "input"),
  component("inputs", "field-action", "FieldAction", "input"),
  component("inputs", "select", "Select"),
  component("inputs", "multi-select", "MultiSelect", "select"),
  component("inputs", "entity-combobox", "EntityCombobox", "select"),
  component("inputs", "user-picker", "UserPicker", "select"),
  component("inputs", "combobox-shell", "ComboboxShell", "select"),
  component("inputs", "language-select", "LanguageSelect", "select"),
  component("inputs", "datetime-input", "DateTimeInput"),
  component("inputs", "timezone-picker", "TimezonePicker", "datetime-input"),
  component("inputs", "checkbox", "Checkbox"),
  component("inputs", "radio-group", "RadioGroup"),
  component("inputs", "scale-buttons", "ScaleButtons", "radio-group"),
  component("inputs", "permission-state-control", "PermissionStateControl", "radio-group"),
  component("inputs", "switch", "Switch"),
  component("inputs", "file-upload-field", "FileUploadField"),
  component("inputs", "form", "Form"),
  component("inputs", "label", "Label", "form"),
  component("inputs", "field-error", "FieldError", "form"),
  component("inputs", "form-rows", "FormRows", "form"),
  component("inputs", "form-columns", "FormColumns", "form"),
  component("inputs", "form-steps", "FormSteps", "form"),
  component("inputs", "form-actions", "FormActions", "form"),
  component("inputs", "draft-submit-bar", "DraftSubmitBar", "form"),
  component("inputs", "contextual-save-bar", "ContextualSaveBar", "form"),
  component("inputs", "publication-fields", "PublicationFormFields", "form"),
  component("inputs", "question-field", "QuestionField"),
  component("inputs", "template-field-control", "TemplateFieldControl", "question-field"),
  component("inputs", "builder-row", "BuilderRow", "question-field"),
  component("navigation", "sidebar", "AppSidebar"),
  component("navigation", "underline-nav", "UnderlineNav"),
  component("navigation", "segmented-control", "SegmentedControl", "underline-nav"),
  component("navigation", "tabs", "Tabs", "underline-nav"),
  component("navigation", "list-toolbar", "ListToolbar"),
  component("navigation", "filter-menu", "FilterMenu", "list-toolbar"),
  component("navigation", "range-pager", "RangePager"),
  component("feedback", "status-badge", "StatusBadge"),
  component("feedback", "count-chip", "CountChip", "status-badge"),
  component("feedback", "save-status", "SaveStatus", "status-badge"),
  component("feedback", "connection-indicator", "ConnectionIndicator", "status-badge"),
  component("feedback", "alert", "Alert"),
  component("feedback", "contextual-error", "ContextualError", "alert"),
  component("feedback", "load-failure", "LoadFailure", "alert"),
  component("feedback", "stale-data-notice", "StaleDataNotice", "alert"),
  component("feedback", "shell-banner", "ShellBanner", "alert"),
  component("feedback", "toast", "Toast"),
  component("feedback", "empty-state", "EmptyState"),
  component("feedback", "outcome-panel", "OutcomePanel", "empty-state"),
  component("feedback", "celebration", "Celebration", "empty-state"),
  component("feedback", "spinner", "Spinner"),
  component("feedback", "skeleton", "Skeleton", "spinner"),
  component("feedback", "progress", "Progress", "spinner"),
  component("feedback", "meter", "Meter", "spinner"),
  component("overlays", "modal", "Modal"),
  component("overlays", "alert-modal", "AlertModal", "modal"),
  component("overlays", "inline-confirm", "InlineConfirm", "modal"),
  component("overlays", "sheet", "Sheet"),
  component("overlays", "side-panel-editor", "SidePanelEditor", "sheet"),
  component("overlays", "dropdown-menu", "DropdownMenu"),
  component("overlays", "popover", "Popover"),
  component("overlays", "tooltip", "Tooltip"),
  component("overlays", "info-hint", "InfoHint", "tooltip"),
  component("overlays", "command", "Command"),
  component("overlays", "shortcut-hint", "ShortcutKbd", "command"),
  component("overlays", "disclosure", "Accordion"),
  component("overlays", "collapsible", "Collapsible", "disclosure"),
  component("data", "data-table", "DataTable"),
  component("data", "mobile-row", "MobileRow", "data-table"),
  component("data", "mobile-facts", "MobileFacts", "data-table"),
  component("data", "row-actions", "RowActions", "data-table"),
  component("data", "table-add-row", "TableAddRow", "data-table"),
  component("data", "sponsor-sheet", "SponsorSheet", "data-table"),
  component("data", "inline-text-cell", "InlineTextCell"),
  component("data", "inline-select-cell", "InlineSelectCell", "inline-text-cell"),
  component("data", "inline-text-form", "InlineTextForm", "inline-text-cell"),
  component("data", "editable-row-actions", "EditableRowActions", "inline-text-cell"),
  component("data", "user-avatar", "UserAvatar"),
  component("data", "avatar-stack", "AvatarStack", "user-avatar"),
  component("data", "person-cell", "PersonCell", "user-avatar"),
  component("data", "avatar", "Avatar", "user-avatar"),
  component("data", "company-mark", "CompanyMark"),
  component("data", "sponsor-logo", "SponsorLogo", "company-mark"),
  component("data", "kpi-strip", "KpiStrip"),
  component("data", "figure-list", "FigureList", "kpi-strip"),
  component("data", "chart-panel", "ChartPanel", "kpi-strip"),
  component("data", "property-list", "PropertyList"),
  component("data", "copy-value", "CopyValue", "property-list"),
  component("data", "qr-code", "QrCode", "property-list"),
  component("data", "markdown", "Markdown"),
  component("data", "expandable-text", "ExpandableText", "markdown"),
  component("data", "section-records", "SectionRecords"),
  component("data", "version-history", "VersionHistoryPanel", "section-records"),
  component("data", "sortable-item", "SortableItem"),
  component("data", "time-grid", "TimeGrid"),
  component("layout", "page-layout", "PageLayout"),
  component("layout", "record-layout", "RecordLayout", "page-layout"),
  component("layout", "split-view", "SplitView", "page-layout"),
  component("layout", "live-bar", "LiveBar", "page-layout"),
  component("layout", "page-header", "PageHeader"),
  component("layout", "back-link", "BackLink", "page-header"),
  component("layout", "page-section", "PageSection"),
  component("layout", "page-row", "PageRow", "page-section"),
  component("layout", "annotated-section", "AnnotatedSection", "page-section"),
  component("layout", "limited-section", "LimitedSection", "page-section"),
  component("layout", "surface", "Surface"),
  component("layout", "auth-card", "AuthCard"),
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
