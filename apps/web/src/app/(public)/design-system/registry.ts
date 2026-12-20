import type { MessageKey } from "@/lib/i18n";

export type DesignSystemGroup = "foundations" | "components" | "patterns";

export interface DesignSystemEntry {
  id: string;
  group: DesignSystemGroup;
  /** Translated name; components are named by their code identifier instead. */
  label?: MessageKey;
  name?: string;
  /** Sentence under a pattern's name saying what it is for. */
  anatomy?: MessageKey;
}

const foundation = (id: string, label: MessageKey): DesignSystemEntry => ({
  id,
  group: "foundations",
  label,
});
const component = (id: string, name: string): DesignSystemEntry => ({
  id,
  group: "components",
  name,
});
const pattern = (id: string, label: MessageKey, anatomy: MessageKey): DesignSystemEntry => ({
  id,
  group: "patterns",
  label,
  anatomy,
});

export const DESIGN_SYSTEM_ENTRIES: readonly DesignSystemEntry[] = [
  foundation("colour", "designSystemFoundationColour"),
  foundation("spacing", "designSystemFoundationSpacing"),
  foundation("radius", "designSystemFoundationRadius"),
  foundation("shadow", "designSystemFoundationShadow"),
  foundation("z-index", "designSystemFoundationZIndex"),
  foundation("typography", "designSystemFoundationTypography"),
  foundation("opacity", "designSystemFoundationOpacity"),
  foundation("motion", "designSystemFoundationMotion"),
  foundation("empty-art", "designSystemFoundationArt"),
  component("button", "Button"),
  component("icon-button", "IconButton"),
  component("status-badge", "StatusBadge"),
  component("count-chip", "CountChip"),
  component("alert", "Alert"),
  component("input", "Input"),
  component("textarea", "Textarea"),
  component("localized-field", "LocalizedField"),
  component("select", "Select"),
  component("checkbox", "Checkbox"),
  component("switch", "Switch"),
  component("underline-nav", "UnderlineNav"),
  component("tabs", "Tabs"),
  component("segmented-control", "SegmentedControl"),
  component("modal", "Modal"),
  component("alert-modal", "AlertModal"),
  component("side-panel-editor", "SidePanelEditor"),
  component("empty-state", "EmptyState"),
  component("skeleton", "Skeleton"),
  component("tooltip", "Tooltip"),
  component("toast", "Toast"),
  component("page-section", "PageSection"),
  component("surface", "Surface"),
  pattern("index", "designSystemViewIndex", "designSystemAnatomyIndex"),
  pattern("record", "designSystemViewRecord", "designSystemAnatomyRecord"),
  pattern("inbox", "designSystemViewInbox", "designSystemAnatomyInbox"),
  pattern("settings", "designSystemViewSettings", "designSystemAnatomySettings"),
  pattern("dashboard", "designSystemViewDashboard", "designSystemAnatomyDashboard"),
  pattern("console", "designSystemViewConsole", "designSystemAnatomyConsole"),
];

export const DESIGN_SYSTEM_GROUPS: readonly { id: DesignSystemGroup; title: MessageKey }[] = [
  { id: "foundations", title: "designSystemGroupFoundations" },
  { id: "components", title: "designSystemGroupComponents" },
  { id: "patterns", title: "designSystemGroupPatterns" },
];

export const DEFAULT_ENTRY = "colour";
