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
  SEARCH_FIELD_DOC,
  TIMEZONE_PICKER_DOC,
} from "./docs-inputs";
import {
  ALERT_MODAL_DOC,
  EMPTY_STATE_DOC,
  MODAL_DOC,
  PAGE_SECTION_DOC,
  SIDE_PANEL_DOC,
  SKELETON_DOC,
  SURFACE_DOC,
  TOAST_DOC,
  TOOLTIP_DOC,
} from "./docs-surfaces";
import {
  ColourPage,
  EmptyArtPage,
  FOUNDATION_SECTIONS,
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

const COMPONENT_DOCS: Record<string, ComponentDoc> = {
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
  skeleton: SKELETON_DOC,
  tooltip: TOOLTIP_DOC,
  toast: TOAST_DOC,
  "page-section": PAGE_SECTION_DOC,
  surface: SURFACE_DOC,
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
};

const FOUNDATION_PAGES: Record<string, () => React.ReactNode> = {
  colour: ColourPage,
  spacing: SpacingPage,
  radius: RadiusPage,
  shadow: ShadowPage,
  "z-index": ZIndexPage,
  typography: TypographyPage,
  opacity: OpacityPage,
  motion: MotionPage,
  "empty-art": EmptyArtPage,
};

export const PATTERN_SPECIMENS: Record<string, () => React.ReactNode> = {
  index: IndexSpecimen,
  record: RecordSpecimen,
  inbox: InboxSpecimen,
  settings: SettingsSpecimen,
  dashboard: DashboardSpecimen,
  console: ConsoleSpecimen,
};

/** What an entry renders, and the anchors of its "On this page" list. */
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
    return { body: <Foundation />, purpose: null, anchors: FOUNDATION_SECTIONS[id] ?? [] };
  return null;
}
