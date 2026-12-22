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
}

const foundation = (id: string, label: MessageKey): DesignSystemEntry => ({
  id,
  group: "foundations",
  label,
});
const component = (
  group: Exclude<DesignSystemGroup, "foundations" | "patterns">,
  id: string,
  name: string,
): DesignSystemEntry => ({ id, group, name });
const pattern = (id: string, label: MessageKey, anatomy: MessageKey): DesignSystemEntry => ({
  id,
  group: "patterns",
  label,
  anatomy,
});

export const DESIGN_SYSTEM_ENTRIES: readonly DesignSystemEntry[] = [
  foundation("principles", "designSystemFoundationPrinciples"),
  foundation("colour", "designSystemFoundationColour"),
  foundation("spacing", "designSystemFoundationSpacing"),
  foundation("radius", "designSystemFoundationRadius"),
  foundation("shadow", "designSystemFoundationShadow"),
  foundation("z-index", "designSystemFoundationZIndex"),
  foundation("typography", "designSystemFoundationTypography"),
  foundation("opacity", "designSystemFoundationOpacity"),
  foundation("motion", "designSystemFoundationMotion"),
  foundation("illustrations", "designSystemFoundationArt"),
  component("actions", "button", "Button"),
  component("actions", "icon-button", "IconButton"),
  component("actions", "plain-button", "PlainButton"),
  component("actions", "submit-button", "SubmitButton"),
  component("actions", "theme-toggle", "ThemeToggle"),
  component("actions", "scale-buttons", "ScaleButtons"),
  component("actions", "info-hint", "InfoHint"),
  component("actions", "shortcut-hint", "ShortcutKbd"),
  component("actions", "permission-state-control", "PermissionStateControl"),
  component("actions", "writing-language-menu", "WritingLanguageMenu"),
  component("inputs", "input", "Input"),
  component("inputs", "textarea", "Textarea"),
  component("inputs", "localized-field", "LocalizedField"),
  component("inputs", "label", "Label"),
  component("inputs", "user-picker", "UserPicker"),
  component("inputs", "entity-combobox", "EntityCombobox"),
  component("inputs", "multilingual-input", "MultilingualInput"),
  component("inputs", "select", "Select"),
  component("inputs", "checkbox", "Checkbox"),
  component("inputs", "switch", "Switch"),
  component("inputs", "password-input", "PasswordInput"),
  component("inputs", "phone-input", "PhoneInput"),
  component("inputs", "search-field", "SearchField"),
  component("inputs", "datetime-input", "DateTimeInput"),
  component("inputs", "multi-select", "MultiSelect"),
  component("inputs", "language-select", "LanguageSelect"),
  component("inputs", "timezone-picker", "TimezonePicker"),
  component("inputs", "choice-card", "ChoiceCard"),
  component("inputs", "radio-group", "RadioGroup"),
  component("inputs", "markdown-field", "MarkdownField"),
  component("inputs", "form-rows", "FormRows"),
  component("inputs", "form", "Form"),
  component("navigation", "underline-nav", "UnderlineNav"),
  component("navigation", "segmented-control", "SegmentedControl"),
  component("navigation", "tabs", "Tabs"),
  component("navigation", "list-toolbar", "ListToolbar"),
  component("navigation", "filter-menu", "FilterMenu"),
  component("navigation", "range-pager", "RangePager"),
  component("feedback", "status-badge", "StatusBadge"),
  component("feedback", "count-chip", "CountChip"),
  component("feedback", "alert", "Alert"),
  component("feedback", "empty-state", "EmptyState"),
  component("feedback", "outcome-panel", "OutcomePanel"),
  component("feedback", "celebration", "Celebration"),
  component("feedback", "skeleton", "Skeleton"),
  component("feedback", "toast", "Toast"),
  component("feedback", "status-dot", "StatusDot"),
  component("feedback", "queue-status-badge", "QueueStatusBadge"),
  component("feedback", "review-status-badge", "ReviewStatusBadge"),
  component("feedback", "publication-status", "VisibilityBadge"),
  component("feedback", "stale-data-notice", "StaleDataNotice"),
  component("feedback", "contextual-error", "ContextualError"),
  component("feedback", "load-failure", "LoadFailure"),
  component("feedback", "save-status", "SaveStatus"),
  component("feedback", "spinner", "Spinner"),
  component("feedback", "progress", "Progress"),
  component("feedback", "connection-indicator", "ConnectionIndicator"),
  component("overlays", "modal", "Modal"),
  component("overlays", "alert-modal", "AlertModal"),
  component("overlays", "side-panel-editor", "SidePanelEditor"),
  component("overlays", "tooltip", "Tooltip"),
  component("overlays", "sheet", "Sheet"),
  component("overlays", "popover", "Popover"),
  component("overlays", "dropdown-menu", "DropdownMenu"),
  component("overlays", "command", "Command"),
  component("overlays", "disclosure", "Accordion"),
  component("overlays", "collapsible", "Collapsible"),
  component("data", "user-avatar", "UserAvatar"),
  component("data", "company-mark", "CompanyMark"),
  component("data", "sponsor-logo", "SponsorLogo"),
  component("data", "avatar", "Avatar"),
  component("data", "mobile-row", "MobileRow"),
  component("data", "version-history", "VersionHistoryPanel"),
  component("data", "qr-code", "QrCode"),
  component("data", "row-actions", "RowActions"),
  component("data", "table-add-row", "TableAddRow"),
  component("data", "chart-panel", "ChartPanel"),
  component("data", "property-list", "PropertyList"),
  component("data", "inline-text-cell", "InlineTextCell"),
  component("data", "inline-select-cell", "InlineSelectCell"),
  component("data", "editable-row-actions", "EditableRowActions"),
  component("data", "sortable-item", "SortableItem"),
  component("data", "markdown", "Markdown"),
  component("data", "section-records", "SectionRecords"),
  component("layout", "page-header", "PageHeader"),
  component("layout", "page-section", "PageSection"),
  component("layout", "separator", "Separator"),
  component("layout", "surface", "Surface"),
  component("layout", "page-toolbar", "PageToolbar"),
  component("layout", "page-layout", "PageLayout"),
  component("layout", "limited-section", "LimitedSection"),
  component("layout", "shell-banner", "ShellBanner"),
  pattern("index", "designSystemViewIndex", "designSystemAnatomyIndex"),
  pattern("record", "designSystemViewRecord", "designSystemAnatomyRecord"),
  pattern("inbox", "designSystemViewInbox", "designSystemAnatomyInbox"),
  pattern("settings", "designSystemViewSettings", "designSystemAnatomySettings"),
  pattern("dashboard", "designSystemViewDashboard", "designSystemAnatomyDashboard"),
  pattern("console", "designSystemViewConsole", "designSystemAnatomyConsole"),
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
