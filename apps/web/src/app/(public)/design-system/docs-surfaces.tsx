"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section, Surface } from "@/components/ui/surface";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";
import { EDITOR_SIZES, MODAL_SIZES, SURFACE_PADDINGS, union } from "./doc-props";
import { ConfirmationModal, DecisionModal, EditorTrigger, ToastDemo } from "./overlay-demos";

export const MODAL_DOC: ComponentDoc = {
  purpose: "dsDocModalPurpose",
  accessibility: "dsDocModalA11y",
  preview: (
    <Preview>
      <DecisionModal />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)" },
    { name: "size", type: union(MODAL_SIZES), default: '"md"' },
    { name: "open / onOpenChange", type: "controlled" },
    { name: "trigger", type: "ReactNode" },
    { name: "footer", type: "ReactNode" },
    { name: "icon", type: "Icon" },
  ],
  guidelines: [{ do: { text: "dsDocModalDo1" }, dont: { text: "dsDocModalDont1" } }],
};

export const ALERT_MODAL_DOC: ComponentDoc = {
  purpose: "dsDocAlertModalPurpose",
  accessibility: "dsDocAlertModalA11y",
  preview: (
    <Preview>
      <ConfirmationModal />
    </Preview>
  ),
  props: [
    { name: "title / description", type: "string (required)" },
    { name: "cancelLabel / confirmLabel", type: "string (required)" },
    { name: "onConfirm", type: "() => void (required)" },
    { name: "destructive", type: "boolean", default: "false" },
    { name: "pending", type: "boolean", default: "false" },
    { name: "reverseActions", type: "boolean", default: "false" },
  ],
  guidelines: [{ do: { text: "dsDocAlertModalDo1" }, dont: { text: "dsDocAlertModalDont1" } }],
};

export const SIDE_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocSidePanelEditorPurpose",
  accessibility: "dsDocSidePanelEditorA11y",
  preview: (
    <Preview>
      <EditorTrigger />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)" },
    { name: "size", type: union(EDITOR_SIZES), default: '"default"' },
    { name: "open / onOpenChange", type: "controlled (required)" },
    { name: "footer", type: "ReactNode" },
  ],
  guidelines: [
    { do: { text: "dsDocSidePanelEditorDo1" }, dont: { text: "dsDocSidePanelEditorDont1" } },
  ],
};

function EmptyStates({ withArt }: { withArt?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="grid w-full gap-8 md:grid-cols-2">
      <EmptyState
        inline
        art={withArt ? "list" : undefined}
        title={t("designSystemSampleEmpty")}
        action={<Button>{t("designSystemSampleInvite")}</Button>}
      />
      <EmptyState
        art={withArt ? "filters" : undefined}
        title={t("noResultsLabel")}
        action={<Button variant="outline">{t("clearFilters")}</Button>}
      />
    </div>
  );
}

export const EMPTY_STATE_DOC: ComponentDoc = {
  purpose: "dsDocEmptyStatePurpose",
  accessibility: "dsDocEmptyStateA11y",
  preview: (
    <Preview>
      <EmptyStates />
    </Preview>
  ),
  variants: (
    <Preview>
      <EmptyStates withArt />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)" },
    { name: "description", type: "string" },
    { name: "action", type: "ReactNode" },
    { name: "inline", type: "boolean", default: "false" },
    { name: "align", type: '"start" | "center"', default: '"start"' },
    { name: "art", type: "EmptyArtKind" },
  ],
  guidelines: [{ do: { text: "dsDocEmptyStateDo1" }, dont: { text: "dsDocEmptyStateDont1" } }],
};

function SkeletonRows() {
  return (
    <div className="w-full max-w-md space-y-2" aria-hidden="true">
      {["a", "b", "c"].map((key) => (
        <Skeleton key={key} className="h-10 w-full" />
      ))}
    </div>
  );
}

function ErrorState() {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md">
      <ContextualError
        message={t("surfacePreviewFailed")}
        onRetry={() => toast.info(t("surfaceDecisionHelp"))}
      />
    </div>
  );
}

export const SKELETON_DOC: ComponentDoc = {
  purpose: "dsDocSkeletonPurpose",
  accessibility: "dsDocSkeletonA11y",
  preview: (
    <Preview>
      <SkeletonRows />
    </Preview>
  ),
  states: (
    <Preview>
      <ErrorState />
    </Preview>
  ),
  props: [{ name: "className", type: "string (sets the shape)" }],
  guidelines: [{ do: { text: "dsDocSkeletonDo1" }, dont: { text: "dsDocSkeletonDont1" } }],
};

function TooltipDemo() {
  const { t } = useLocale();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <IconButton label={t("designSystemTooltipLabel")} variant="outline">
          <InfoIcon aria-hidden="true" />
        </IconButton>
      </TooltipTrigger>
      <TooltipContent>{t("designSystemTooltipLabel")}</TooltipContent>
    </Tooltip>
  );
}

export const TOOLTIP_DOC: ComponentDoc = {
  purpose: "dsDocTooltipPurpose",
  accessibility: "dsDocTooltipA11y",
  preview: (
    <Preview>
      <TooltipDemo />
    </Preview>
  ),
  props: [
    { name: "TooltipTrigger asChild", type: "boolean" },
    { name: "TooltipContent side", type: '"top" | "right" | "bottom" | "left"', default: '"top"' },
    { name: "delayDuration", type: "number", default: "500" },
  ],
  guidelines: [{ do: { text: "dsDocTooltipDo1" }, dont: { text: "dsDocTooltipDont1" } }],
};

export const TOAST_DOC: ComponentDoc = {
  purpose: "dsDocToastPurpose",
  accessibility: "dsDocToastA11y",
  preview: (
    <Preview className="block">
      <ToastDemo />
    </Preview>
  ),
  props: [
    { name: "toast.success / info / error", type: "(title, options?) => void" },
    { name: "options.description", type: "string" },
    { name: "options.action", type: "{ label, onClick }" },
  ],
  guidelines: [{ do: { text: "dsDocToastDo1" }, dont: { text: "dsDocToastDont1" } }],
};

function PageSectionDemo() {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-xl">
      <PageSection
        prominent
        title={t("projects")}
        action={<Button variant="link">{t("clearFilters")}</Button>}
      >
        <RowList>
          <PageRow href={null} title="Open Campus" />
          <PageRow href={null} title="Hack the Planet" />
        </RowList>
      </PageSection>
    </div>
  );
}

export const PAGE_SECTION_DOC: ComponentDoc = {
  purpose: "dsDocPageSectionPurpose",
  accessibility: "dsDocPageSectionA11y",
  preview: (
    <Preview>
      <PageSectionDemo />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)" },
    { name: "action", type: "ReactNode" },
    { name: "anchor", type: "string" },
    { name: "prominent", type: "boolean", default: "false" },
  ],
  guidelines: [{ do: { text: "dsDocPageSectionDo1" }, dont: { text: "dsDocPageSectionDont1" } }],
};

function SurfaceSamples() {
  return (
    <div className="space-y-3">
      {SURFACE_PADDINGS.map((padding) => (
        <MatrixRow key={padding} label={padding}>
          <Surface padding={padding} className="w-48 text-sm">
            {padding}
          </Surface>
        </MatrixRow>
      ))}
    </div>
  );
}

export const SURFACE_DOC: ComponentDoc = {
  purpose: "dsDocSurfacePurpose",
  accessibility: "dsDocSurfaceA11y",
  preview: (
    <Preview>
      <Section padding="default" className="text-sm">
        {"Section"}
      </Section>
      <Surface className="text-sm">{"Surface"}</Surface>
    </Preview>
  ),
  variants: <SurfaceSamples />,
  props: [
    { name: "padding", type: union(SURFACE_PADDINGS), default: '"default"' },
    { name: "Section", type: "<section> landmark" },
    { name: "Surface", type: "<div>" },
  ],
  guidelines: [{ do: { text: "dsDocSurfaceDo1" }, dont: { text: "dsDocSurfaceDont1" } }],
};
