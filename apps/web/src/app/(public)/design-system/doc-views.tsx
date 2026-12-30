"use client";

import { DESIGN_SYSTEM_ENTRIES, familyOf } from "@/lib/design-system-registry";
import type { MessageKey } from "@/lib/i18n";
import { ColourPage } from "./colour-page";
import {
  type ComponentDoc,
  ComponentPage,
  DOC_SECTIONS,
  type DocSectionId,
  sectionsOf,
} from "./doc-kit";
import { BUTTON_DOC, ICON_BUTTON_DOC } from "./docs-actions";
import { AUTH_CARD_DOC, AUTH_FIELDS_DOC, FORM_STEPS_DOC } from "./docs-auth";
import { LINK_BUTTON_DOC, LINK_ICON_BUTTON_DOC, SPLIT_BUTTON_DOC } from "./docs-button-family";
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
  ACTION_GROUP_DOC,
  ANNOTATED_SECTION_DOC,
  BACK_LINK_DOC,
  CONTEXTUAL_SAVE_BAR_DOC,
  DATA_TABLE_DOC,
  DISCLOSURE_BUTTON_DOC,
  FORM_ACTIONS_DOC,
  INLINE_CONFIRM_DOC,
  INLINE_TEXT_FORM_DOC,
  KPI_STRIP_DOC,
  LIST_PREVIEW_DOC,
  LIVE_BAR_DOC,
  PAGE_ROW_DOC,
  RECORD_LAYOUT_DOC,
  SPLIT_VIEW_DOC,
  TIME_GRID_DOC,
} from "./docs-core";
import {
  AVATAR_DOC,
  AVATAR_STACK_DOC,
  CHART_PANEL_DOC,
  COMPANY_MARK_DOC,
  MARKDOWN_DOC,
  QR_CODE_DOC,
  ROW_ACTIONS_DOC,
  SECTION_RECORDS_DOC,
  SPONSOR_LOGO_DOC,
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
  CONTEXTUAL_ERROR_DOC,
  LOAD_FAILURE_DOC,
  SAVE_STATUS_DOC,
  STALE_DATA_DOC,
  TOAST_DOC,
} from "./docs-feedback";
import {
  BUILDER_ROW_DOC,
  COMBOBOX_SHELL_DOC,
  EVALUATIONS_TABLE_DOC,
  FIELD_ERROR_DOC,
  FILE_UPLOAD_DOC,
  HINT_DOC,
  JUDGING_FORM_EDITOR_DOC,
  PUBLICATION_FIELDS_DOC,
  QUESTION_FIELD_DOC,
  TEMPLATE_FIELD_DOC,
} from "./docs-fields";
import { CHECKBOX_DOC, INPUT_DOC, SELECT_DOC, SWITCH_DOC, TEXTAREA_DOC } from "./docs-forms";
import {
  DATETIME_INPUT_DOC,
  FIELD_ACTION_DOC,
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
  PAGE_HEADER_DOC,
  PAGE_LAYOUT_DOC,
  PAGE_SECTION_DOC,
  SHELL_BANNER_DOC,
  SURFACE_DOC,
} from "./docs-layout";
import { PROGRESS_DOC, SKELETON_DOC, SPINNER_DOC } from "./docs-loading";
import { DRAFT_SUBMIT_BAR_DOC, FORM_COLUMNS_DOC } from "./docs-long-form";
import { MERGE_DIALOG_DOC } from "./docs-merge";
import {
  FILTER_MENU_DOC,
  LIST_TOOLBAR_DOC,
  RANGE_PAGER_DOC,
  SEGMENTED_DOC,
  TABS_DOC,
  UNDERLINE_NAV_DOC,
} from "./docs-navigation";
import { CELEBRATION_DOC, OUTCOME_PANEL_DOC } from "./docs-outcomes";
import {
  COMMAND_DOC,
  DISCLOSURE_DOC,
  DROPDOWN_MENU_DOC,
  POPOVER_DOC,
  SHEET_DOC,
} from "./docs-overlays";
import {
  EXPANDABLE_TEXT_DOC,
  FIGURE_LIST_DOC,
  MOBILE_FACTS_DOC,
  MOBILE_ROW_DOC,
  PERSON_CELL_DOC,
  VERSION_HISTORY_DOC,
} from "./docs-records";
import {
  COPY_VALUE_DOC,
  METER_DOC,
  MORE_MENU_DOC,
  SPONSOR_SHEET_DOC,
  STAR_BUTTON_DOC,
} from "./docs-shared";
import { SIDEBAR_DOC } from "./docs-sidebar";
import { ALERT_DOC, COUNT_CHIP_DOC, EMPTY_STATE_DOC, STATUS_BADGE_DOC } from "./docs-status";
import { ALERT_MODAL_DOC, MODAL_DOC, SIDE_PANEL_DOC, TOOLTIP_DOC } from "./docs-surfaces";
import { GLANCES } from "./family-glances";
import {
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
import { PATTERNS } from "./pattern-pages";

export const COMPONENT_DOCS: Record<string, ComponentDoc> = {
  button: BUTTON_DOC,
  "icon-button": ICON_BUTTON_DOC,
  "link-button": LINK_BUTTON_DOC,
  "link-icon-button": LINK_ICON_BUTTON_DOC,
  "split-button": SPLIT_BUTTON_DOC,
  "status-badge": STATUS_BADGE_DOC,
  "count-chip": COUNT_CHIP_DOC,
  alert: ALERT_DOC,
  input: INPUT_DOC,
  textarea: TEXTAREA_DOC,
  select: SELECT_DOC,
  checkbox: CHECKBOX_DOC,
  switch: SWITCH_DOC,
  sidebar: SIDEBAR_DOC,
  "underline-nav": UNDERLINE_NAV_DOC,
  "segmented-control": SEGMENTED_DOC,
  modal: MODAL_DOC,
  "alert-modal": ALERT_MODAL_DOC,
  "merge-dialog": MERGE_DIALOG_DOC,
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
  "avatar-stack": AVATAR_STACK_DOC,
  "company-mark": COMPANY_MARK_DOC,
  "person-cell": PERSON_CELL_DOC,
  "figure-list": FIGURE_LIST_DOC,
  "mobile-facts": MOBILE_FACTS_DOC,
  "expandable-text": EXPANDABLE_TEXT_DOC,
  "qr-code": QR_CODE_DOC,
  "row-actions": ROW_ACTIONS_DOC,
  "table-add-row": TABLE_ADD_ROW_DOC,
  markdown: MARKDOWN_DOC,
  "section-records": SECTION_RECORDS_DOC,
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
  "field-action": FIELD_ACTION_DOC,
  "password-input": PASSWORD_INPUT_DOC,
  "auth-fields": AUTH_FIELDS_DOC,
  "form-steps": FORM_STEPS_DOC,
  "auth-card": AUTH_CARD_DOC,
  "phone-input": PHONE_INPUT_DOC,
  "search-field": SEARCH_FIELD_DOC,
  "datetime-input": DATETIME_INPUT_DOC,
  "multi-select": MULTI_SELECT_DOC,
  "language-select": LANGUAGE_SELECT_DOC,
  "timezone-picker": TIMEZONE_PICKER_DOC,
  "radio-group": RADIO_GROUP_DOC,
  "markdown-field": MARKDOWN_FIELD_DOC,
  "form-rows": FORM_ROWS_DOC,
  form: FORM_DOC,
  "field-error": FIELD_ERROR_DOC,
  hint: HINT_DOC,
  "combobox-shell": COMBOBOX_SHELL_DOC,
  "template-field-control": TEMPLATE_FIELD_DOC,
  "question-field": QUESTION_FIELD_DOC,
  "builder-row": BUILDER_ROW_DOC,
  "judging-form-editor": JUDGING_FORM_EDITOR_DOC,
  "evaluations-table": EVALUATIONS_TABLE_DOC,
  "publication-fields": PUBLICATION_FIELDS_DOC,
  "file-upload-field": FILE_UPLOAD_DOC,
  "stale-data-notice": STALE_DATA_DOC,
  spinner: SPINNER_DOC,
  progress: PROGRESS_DOC,
  "upload-button": UPLOAD_BUTTON_DOC,
  "transfer-list": TRANSFER_LIST_DOC,
  "connection-indicator": CONNECTION_DOC,
  "chart-panel": CHART_PANEL_DOC,
  "more-menu": MORE_MENU_DOC,
  "star-button": STAR_BUTTON_DOC,
  "copy-value": COPY_VALUE_DOC,
  meter: METER_DOC,
  "sponsor-sheet": SPONSOR_SHEET_DOC,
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
  "sponsor-logo": SPONSOR_LOGO_DOC,
  tabs: TABS_DOC,
  "data-table": DATA_TABLE_DOC,
  "kpi-strip": KPI_STRIP_DOC,
  "page-row": PAGE_ROW_DOC,
  "record-layout": RECORD_LAYOUT_DOC,
  "split-view": SPLIT_VIEW_DOC,
  "list-preview": LIST_PREVIEW_DOC,
  "live-bar": LIVE_BAR_DOC,
  "contextual-save-bar": CONTEXTUAL_SAVE_BAR_DOC,
  "form-columns": FORM_COLUMNS_DOC,
  "draft-submit-bar": DRAFT_SUBMIT_BAR_DOC,
  "annotated-section": ANNOTATED_SECTION_DOC,
  "action-group": ACTION_GROUP_DOC,
  "form-actions": FORM_ACTIONS_DOC,
  "inline-confirm": INLINE_CONFIRM_DOC,
  "inline-text-form": INLINE_TEXT_FORM_DOC,
  "disclosure-button": DISCLOSURE_BUTTON_DOC,
  "back-link": BACK_LINK_DOC,
  "time-grid": TIME_GRID_DOC,
};

import { CampaignPiecesPage } from "./campaign-pieces-page";
import {
  COLLAPSIBLE_DOC,
  ENTITY_COMBOBOX_DOC,
  LABEL_DOC,
  MULTILINGUAL_INPUT_DOC,
  USER_PICKER_DOC,
} from "./docs-reference";
import { TRANSFER_LIST_DOC, UPLOAD_BUTTON_DOC } from "./docs-uploads";
import { PRINCIPLE_ANCHORS, PrinciplesPage } from "./foundation-principles";
import { IconsPage } from "./icons-page";
import { WritingPage } from "./writing-page";

const FOUNDATION_PURPOSE: Record<string, MessageKey> = {
  colour: "dsFoundationColourPurpose",
  radius: "dsFoundationRadiusPurpose",
  shadow: "dsFoundationShadowPurpose",
  "z-index": "dsFoundationZIndexPurpose",
  typography: "dsFoundationTypographyPurpose",
  opacity: "dsFoundationOpacityPurpose",
  motion: "dsFoundationMotionPurpose",
  icons: "dsFoundationIconsPurpose",
  illustrations: "dsFoundationArtPurpose",
  "campaign-pieces": "dsFoundationPiecesPurpose",
};

const FOUNDATION_PAGES: Record<string, () => React.ReactNode> = {
  principles: PrinciplesPage,
  writing: WritingPage,
  colour: ColourPage,
  spacing: SpacingPage,
  radius: RadiusPage,
  shadow: ShadowPage,
  "z-index": ZIndexPage,
  typography: TypographyPage,
  opacity: OpacityPage,
  motion: MotionPage,
  icons: IconsPage,
  illustrations: IllustrationsPage,
  "campaign-pieces": CampaignPiecesPage,
};

export { PATTERN_SPECIMENS } from "./pattern-pages";

/** Its own links, then every entry that names it, so no link goes one way only. */
export function relatedOf(id: string): readonly string[] {
  const entry = DESIGN_SYSTEM_ENTRIES.find((other) => other.id === id);
  const own = COMPONENT_DOCS[id].related ?? [];
  const shown = new Set([
    id,
    ...own.map((link) => link.split("#")[0]),
    ...(entry ? familyOf(entry).map((member) => member.id) : []),
  ]);
  const inbound = Object.entries(COMPONENT_DOCS)
    .filter(
      ([other, doc]) => !shown.has(other) && doc.related?.some((link) => link.split("#")[0] === id),
    )
    .map(([other]) => other);
  return [...own, ...inbound];
}

export function viewOf(id: string): {
  body: React.ReactNode;
  purpose: MessageKey | null;
  anchors: readonly { id: string; title: MessageKey }[];
} | null {
  if (COMPONENT_DOCS[id]) {
    const doc = { ...COMPONENT_DOCS[id], related: relatedOf(id) };
    const entry = DESIGN_SYSTEM_ENTRIES.find((other) => other.id === id);
    const family = entry && !entry.family ? familyOf(entry) : [];
    return {
      body: (
        <ComponentPage
          doc={doc}
          family={family.map((member) => ({
            entry: member,
            glance: GLANCES[member.id],
            purpose: COMPONENT_DOCS[member.id].purpose,
          }))}
        />
      ),
      purpose: doc.purpose,
      anchors: sectionsOf(doc, family.length > 0).map((section: DocSectionId) => ({
        id: section,
        title: DOC_SECTIONS[section],
      })),
    };
  }
  const Foundation = FOUNDATION_PAGES[id];
  if (Foundation)
    return {
      body: <Foundation />,
      purpose: FOUNDATION_PURPOSE[id] ?? null,
      anchors: id === "principles" ? PRINCIPLE_ANCHORS : (FOUNDATION_SECTIONS[id] ?? []),
    };
  const pattern = PATTERNS[id];
  if (pattern) return { body: null, purpose: pattern.purpose, anchors: [] };
  return null;
}
