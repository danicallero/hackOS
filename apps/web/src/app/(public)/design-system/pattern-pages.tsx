"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { PageLayout } from "@/components/common/page-layout";
import { DESIGN_SYSTEM_ENTRIES } from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { AuthSpecimen } from "./auth-specimen";
import { CanvasSpecimen } from "./canvas-specimen";
import { entryName } from "./doc-kit";
import { InboxSpecimen, IndexSpecimen } from "./list-specimens";
import { ConsoleSpecimen, DashboardSpecimen } from "./live-specimens";
import { MessagesSpecimen } from "./messages-page";
import { PlannerSpecimen } from "./planner-specimen";
import { RecordSpecimen, SettingsSpecimen } from "./record-specimens";
import { designSystemHref } from "./samples";
import { ShortIndexSpecimen } from "./short-index-specimen";

interface Pattern {
  purpose: MessageKey;
  Specimen: () => ReactNode;
  uses: readonly string[];
  width?: ComponentProps<typeof PageLayout>["width"];
}

export const PATTERNS: Record<string, Pattern> = {
  index: {
    purpose: "designSystemUseIndex",
    Specimen: IndexSpecimen,
    uses: [
      "page-header",
      "underline-nav",
      "list-toolbar",
      "filter-menu",
      "data-table",
      "row-actions",
      "side-panel-editor",
    ],
  },
  "short-index": {
    purpose: "designSystemUseShortIndex",
    Specimen: ShortIndexSpecimen,
    uses: ["page-header", "page-section", "status-badge", "modal"],
    width: "reading",
  },
  record: {
    purpose: "designSystemUseRecord",
    Specimen: RecordSpecimen,
    uses: [
      "page-header",
      "record-layout",
      "underline-nav",
      "property-list",
      "page-section",
      "status-badge",
      "empty-state",
    ],
  },
  inbox: {
    purpose: "designSystemUseInbox",
    Specimen: InboxSpecimen,
    uses: ["page-header", "split-view", "list-toolbar", "toast", "empty-state"],
  },
  settings: {
    purpose: "designSystemUseSettings",
    Specimen: SettingsSpecimen,
    uses: [
      "page-header",
      "annotated-section",
      "form-rows",
      "datetime-input",
      "contextual-save-bar",
      "contextual-error",
    ],
  },
  dashboard: {
    purpose: "designSystemUseDashboard",
    Specimen: DashboardSpecimen,
    uses: ["page-header", "underline-nav", "kpi-strip", "chart-panel"],
  },
  console: {
    purpose: "designSystemUseConsole",
    Specimen: ConsoleSpecimen,
    uses: ["page-header", "live-bar", "connection-indicator", "page-section", "empty-state"],
  },
  planner: {
    purpose: "designSystemUsePlanner",
    Specimen: PlannerSpecimen,
    uses: ["page-header", "time-grid", "segmented-control", "popover", "page-section"],
  },
  canvas: {
    purpose: "designSystemUseCanvas",
    Specimen: CanvasSpecimen,
    uses: [
      "page-header",
      "record-layout",
      "icon-button",
      "popover",
      "sortable-item",
      "contextual-save-bar",
    ],
  },
  auth: {
    purpose: "designSystemUseAuth",
    Specimen: AuthSpecimen,
    uses: ["auth-card", "auth-fields", "form-steps"],
  },
  messages: {
    purpose: "designSystemUseMessages",
    Specimen: MessagesSpecimen,
    // Its table already links every component.
    uses: [],
  },
};

function PatternPage({ Specimen, uses, width = "workspace" }: Pattern) {
  const { t } = useLocale();
  return (
    <>
      <PageLayout width={width}>
        <Specimen />
      </PageLayout>
      {uses.length > 0 && (
        <nav aria-label={t("designSystemComponentsUsed")} className="mt-10 border-t pt-4">
          <p className="type-label">{t("designSystemComponentsUsed")}</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {DESIGN_SYSTEM_ENTRIES.filter((entry) => uses.includes(entry.id)).map((entry) => (
              <li key={entry.id}>
                <Link href={designSystemHref(entry.id)} className="underline underline-offset-4">
                  {entryName(entry, t)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}

export const PATTERN_SPECIMENS: Record<string, () => ReactNode> = Object.fromEntries(
  Object.entries(PATTERNS).map(([id, pattern]) => [id, () => <PatternPage {...pattern} />]),
);
