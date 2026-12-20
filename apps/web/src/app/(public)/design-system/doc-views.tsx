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
  CHECKBOX_DOC,
  INPUT_DOC,
  LOCALIZED_FIELD_DOC,
  SEGMENTED_DOC,
  SELECT_DOC,
  SWITCH_DOC,
  TABS_DOC,
  TEXTAREA_DOC,
  UNDERLINE_NAV_DOC,
} from "./docs-forms";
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
  tabs: TABS_DOC,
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
