"use client";

import type { MessageKey } from "@/lib/i18n";
import {
  type ComponentDoc,
  ComponentPage,
  DOC_SECTIONS,
  type DocSectionId,
  sectionsOf,
} from "./doc-kit";
import {
  ALERT_DOC,
  BUTTON_DOC,
  COUNT_CHIP_DOC,
  ICON_BUTTON_DOC,
  STATUS_BADGE_DOC,
} from "./docs-actions";
import {
  INFO_HINT_DOC,
  PERMISSION_STATE_DOC,
  PLAIN_BUTTON_DOC,
  SCALE_BUTTONS_DOC,
  SHORTCUT_HINT_DOC,
  SUBMIT_BUTTON_DOC,
  THEME_TOGGLE_DOC,
  WRITING_LANGUAGE_DOC,
} from "./docs-controls";
import {
  CHART_PANEL_DOC,
  COMPANY_MARK_DOC,
  MARKDOWN_DOC,
  QR_CODE_DOC,
  ROW_ACTIONS_DOC,
  SECTION_RECORDS_DOC,
  TABLE_ADD_ROW_DOC,
  USER_AVATAR_DOC,
} from "./docs-data";
import {
  EDITABLE_ROW_ACTIONS_DOC,
  INLINE_SELECT_CELL_DOC,
  INLINE_TEXT_CELL_DOC,
  PROPERTY_LIST_DOC,
  SORTABLE_ITEM_DOC,
} from "./docs-editing";
import {
  CONNECTION_DOC,
  PROGRESS_DOC,
  PUBLICATION_STATUS_DOC,
  QUEUE_STATUS_DOC,
  REVIEW_STATUS_DOC,
  SPINNER_DOC,
  STALE_DATA_DOC,
  STATUS_DOT_DOC,
} from "./docs-feedback";
import {
  CHECKBOX_DOC,
  INPUT_DOC,
  LOCALIZED_FIELD_DOC,
  SEGMENTED_DOC,
  SELECT_DOC,
  SWITCH_DOC,
  TEXTAREA_DOC,
  UNDERLINE_NAV_DOC,
} from "./docs-forms";
import {
  CHOICE_CARD_DOC,
  DATETIME_INPUT_DOC,
  FORM_DOC,
  FORM_ROWS_DOC,
  LANGUAGE_SELECT_DOC,
  MARKDOWN_FIELD_DOC,
  MULTI_SELECT_DOC,
  PASSWORD_INPUT_DOC,
  PHONE_INPUT_DOC,
  RADIO_GROUP_DOC,
  SEARCH_FIELD_DOC,
  TIMEZONE_PICKER_DOC,
} from "./docs-inputs";
import {
  LIMITED_SECTION_DOC,
  PAGE_LAYOUT_DOC,
  PAGE_TOOLBAR_DOC,
  SHELL_BANNER_DOC,
} from "./docs-layout";
import { FILTER_MENU_DOC, RANGE_PAGER_DOC } from "./docs-navigation";
import {
  COMMAND_DOC,
  DISCLOSURE_DOC,
  DROPDOWN_MENU_DOC,
  POPOVER_DOC,
  SHEET_DOC,
} from "./docs-overlays";
import {
  ALERT_MODAL_DOC,
  CELEBRATION_DOC,
  EMPTY_STATE_DOC,
  MODAL_DOC,
  OUTCOME_PANEL_DOC,
  PAGE_SECTION_DOC,
  SIDE_PANEL_DOC,
  SKELETON_DOC,
  SURFACE_DOC,
  TOAST_DOC,
  TOOLTIP_DOC,
} from "./docs-surfaces";
import {
  ColourPage,
  FOUNDATION_SECTIONS,
  IllustrationsPage,
  MotionPage,
  OpacityPage,
  RadiusPage,
  ShadowPage,
  SpacingPage,
  TypographyPage,
  ZIndexPage,
} from "./foundation-pages";
import { InboxSpecimen, IndexSpecimen } from "./list-specimens";
import { ConsoleSpecimen, DashboardSpecimen } from "./live-specimens";
import { RecordSpecimen, SettingsSpecimen } from "./record-specimens";

export const COMPONENT_DOCS: Record<string, ComponentDoc> = {
  button: BUTTON_DOC,
  "icon-button": ICON_BUTTON_DOC,
  "status-badge": STATUS_BADGE_DOC,
  "count-chip": COUNT_CHIP_DOC,
  alert: ALERT_DOC,
  input: INPUT_DOC,
  textarea: TEXTAREA_DOC,
  "localized-field": LOCALIZED_FIELD_DOC,
  select: SELECT_DOC,
  checkbox: CHECKBOX_DOC,
  switch: SWITCH_DOC,
  "underline-nav": UNDERLINE_NAV_DOC,
  "segmented-control": SEGMENTED_DOC,
  modal: MODAL_DOC,
  "alert-modal": ALERT_MODAL_DOC,
  "side-panel-editor": SIDE_PANEL_DOC,
  "empty-state": EMPTY_STATE_DOC,
  "outcome-panel": OUTCOME_PANEL_DOC,
  celebration: CELEBRATION_DOC,
  skeleton: SKELETON_DOC,
  tooltip: TOOLTIP_DOC,
  toast: TOAST_DOC,
  "page-section": PAGE_SECTION_DOC,
  surface: SURFACE_DOC,
  sheet: SHEET_DOC,
  popover: POPOVER_DOC,
  "dropdown-menu": DROPDOWN_MENU_DOC,
  command: COMMAND_DOC,
  disclosure: DISCLOSURE_DOC,
  "filter-menu": FILTER_MENU_DOC,
  "range-pager": RANGE_PAGER_DOC,
  "user-avatar": USER_AVATAR_DOC,
  "company-mark": COMPANY_MARK_DOC,
  "qr-code": QR_CODE_DOC,
  "row-actions": ROW_ACTIONS_DOC,
  "table-add-row": TABLE_ADD_ROW_DOC,
  markdown: MARKDOWN_DOC,
  "section-records": SECTION_RECORDS_DOC,
  "page-toolbar": PAGE_TOOLBAR_DOC,
  "page-layout": PAGE_LAYOUT_DOC,
  "limited-section": LIMITED_SECTION_DOC,
  "shell-banner": SHELL_BANNER_DOC,
  "plain-button": PLAIN_BUTTON_DOC,
  "submit-button": SUBMIT_BUTTON_DOC,
  "theme-toggle": THEME_TOGGLE_DOC,
  "scale-buttons": SCALE_BUTTONS_DOC,
  "info-hint": INFO_HINT_DOC,
  "shortcut-hint": SHORTCUT_HINT_DOC,
  "permission-state-control": PERMISSION_STATE_DOC,
  "writing-language-menu": WRITING_LANGUAGE_DOC,
  "password-input": PASSWORD_INPUT_DOC,
  "phone-input": PHONE_INPUT_DOC,
  "search-field": SEARCH_FIELD_DOC,
  "datetime-input": DATETIME_INPUT_DOC,
  "multi-select": MULTI_SELECT_DOC,
  "language-select": LANGUAGE_SELECT_DOC,
  "timezone-picker": TIMEZONE_PICKER_DOC,
  "choice-card": CHOICE_CARD_DOC,
  "radio-group": RADIO_GROUP_DOC,
  "markdown-field": MARKDOWN_FIELD_DOC,
  "form-rows": FORM_ROWS_DOC,
  form: FORM_DOC,
  "status-dot": STATUS_DOT_DOC,
  "queue-status-badge": QUEUE_STATUS_DOC,
  "review-status-badge": REVIEW_STATUS_DOC,
  "publication-status": PUBLICATION_STATUS_DOC,
  "stale-data-notice": STALE_DATA_DOC,
  spinner: SPINNER_DOC,
  progress: PROGRESS_DOC,
  "connection-indicator": CONNECTION_DOC,
  "chart-panel": CHART_PANEL_DOC,
  "property-list": PROPERTY_LIST_DOC,
  "inline-text-cell": INLINE_TEXT_CELL_DOC,
  "inline-select-cell": INLINE_SELECT_CELL_DOC,
  "editable-row-actions": EDITABLE_ROW_ACTIONS_DOC,
  "sortable-item": SORTABLE_ITEM_DOC,
  avatar: AVATAR_DOC,
  "entity-combobox": ENTITY_COMBOBOX_DOC,
  "mobile-row": MOBILE_ROW_DOC,
  "multilingual-input": MULTILINGUAL_INPUT_DOC,
  "user-picker": USER_PICKER_DOC,
  "version-history": VERSION_HISTORY_DOC,
  collapsible: COLLAPSIBLE_DOC,
  "contextual-error": CONTEXTUAL_ERROR_DOC,
  "load-failure": LOAD_FAILURE_DOC,
  label: LABEL_DOC,
  "list-toolbar": LIST_TOOLBAR_DOC,
  "page-header": PAGE_HEADER_DOC,
  "save-status": SAVE_STATUS_DOC,
  separator: SEPARATOR_DOC,
  "sponsor-logo": SPONSOR_LOGO_DOC,
  tabs: TABS_DOC,
};

import {
  AVATAR_DOC,
  COLLAPSIBLE_DOC,
  CONTEXTUAL_ERROR_DOC,
  ENTITY_COMBOBOX_DOC,
  LABEL_DOC,
  LIST_TOOLBAR_DOC,
  LOAD_FAILURE_DOC,
  MOBILE_ROW_DOC,
  MULTILINGUAL_INPUT_DOC,
  PAGE_HEADER_DOC,
  SAVE_STATUS_DOC,
  SEPARATOR_DOC,
  SPONSOR_LOGO_DOC,
  TABS_DOC,
  USER_PICKER_DOC,
  VERSION_HISTORY_DOC,
} from "./docs-reference";
import { PRINCIPLE_ANCHORS, PrinciplesPage } from "./foundation-principles";

const FOUNDATION_PURPOSE: Record<string, MessageKey> = {
  principles: "dsFoundationPrinciplesPurpose",
  colour: "dsFoundationColourPurpose",
  spacing: "dsFoundationSpacingPurpose",
  radius: "dsFoundationRadiusPurpose",
  shadow: "dsFoundationShadowPurpose",
  "z-index": "dsFoundationZIndexPurpose",
  typography: "dsFoundationTypographyPurpose",
  opacity: "dsFoundationOpacityPurpose",
  motion: "dsFoundationMotionPurpose",
  illustrations: "dsFoundationArtPurpose",
};

const FOUNDATION_PAGES: Record<string, () => React.ReactNode> = {
  principles: PrinciplesPage,
  colour: ColourPage,
  spacing: SpacingPage,
  radius: RadiusPage,
  shadow: ShadowPage,
  "z-index": ZIndexPage,
  typography: TypographyPage,
  opacity: OpacityPage,
  motion: MotionPage,
  illustrations: IllustrationsPage,
};

export const PATTERN_SPECIMENS: Record<string, () => React.ReactNode> = {
  index: IndexSpecimen,
  record: RecordSpecimen,
  inbox: InboxSpecimen,
  settings: SettingsSpecimen,
  dashboard: DashboardSpecimen,
  console: ConsoleSpecimen,
};

export function viewOf(id: string): {
  body: React.ReactNode;
  purpose: MessageKey | null;
  anchors: readonly { id: string; title: MessageKey }[];
} | null {
  const doc = COMPONENT_DOCS[id];
  if (doc)
    return {
      body: <ComponentPage doc={doc} />,
      purpose: doc.purpose,
      anchors: sectionsOf(doc).map((section: DocSectionId) => ({
        id: section,
        title: DOC_SECTIONS[section],
      })),
    };
  const Foundation = FOUNDATION_PAGES[id];
  if (Foundation)
    return {
      body: <Foundation />,
      purpose: FOUNDATION_PURPOSE[id] ?? null,
      anchors: id === "principles" ? PRINCIPLE_ANCHORS : (FOUNDATION_SECTIONS[id] ?? []),
    };
  return null;
}
