"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import {
  SkeletonForm,
  SkeletonPageHeader,
  SkeletonProperties,
  SkeletonRecord,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
} from "@/components/common/skeletons";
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
  usage: "dsDocModalUsage",
  related: ["alert-modal", "side-panel-editor"],
  accessibility: "dsDocModalA11y",
  preview: (
    <Preview>
      <DecisionModal />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)", description: "dsPropTitle", required: true },
    { name: "size", type: union(MODAL_SIZES), default: '"md"', description: "dsPropModalSize" },
    { name: "open / onOpenChange", type: "controlled", description: "dsPropModalOpenOnopenchange" },
    { name: "trigger", type: "ReactNode", description: "dsPropModalTrigger" },
    { name: "footer", type: "ReactNode", description: "dsPropModalFooter" },
    { name: "icon", type: "Icon", description: "dsPropModalIcon" },
  ],
  guidelines: [{ do: { text: "dsDocModalDo1" }, dont: { text: "dsDocModalDont1" } }],
};

export const ALERT_MODAL_DOC: ComponentDoc = {
  purpose: "dsDocAlertModalPurpose",
  usage: "dsDocAlertModalUsage",
  related: ["modal", "toast", "button"],
  accessibility: "dsDocAlertModalA11y",
  preview: (
    <Preview>
      <ConfirmationModal />
    </Preview>
  ),
  props: [
    {
      name: "title / description",
      type: "string (required)",
      description: "dsPropAlertModalTitleDescription",
      required: true,
    },
    {
      name: "cancelLabel / confirmLabel",
      type: "string (required)",
      description: "dsPropAlertModalCancellabelConfirmlabel",
      required: true,
    },
    {
      name: "onConfirm",
      type: "() => void (required)",
      description: "dsPropAlertModalOnconfirm",
      required: true,
    },
    {
      name: "destructive",
      type: "boolean",
      default: "false",
      description: "dsPropAlertModalDestructive",
    },
    { name: "pending", type: "boolean", default: "false", description: "dsPropAlertModalPending" },
    {
      name: "reverseActions",
      type: "boolean",
      default: "false",
      description: "dsPropAlertModalReverseactions",
    },
  ],
  guidelines: [{ do: { text: "dsDocAlertModalDo1" }, dont: { text: "dsDocAlertModalDont1" } }],
};

export const SIDE_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocSidePanelEditorPurpose",
  usage: "dsDocSidePanelEditorUsage",
  related: ["modal", "surface"],
  accessibility: "dsDocSidePanelEditorA11y",
  preview: (
    <Preview>
      <EditorTrigger />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)", description: "dsPropTitle", required: true },
    {
      name: "size",
      type: union(EDITOR_SIZES),
      default: '"default"',
      description: "dsPropSidePanelSize",
    },
    {
      name: "open / onOpenChange",
      type: "controlled (required)",
      description: "dsPropSidePanelOpenOnopenchange",
      required: true,
    },
    { name: "footer", type: "ReactNode", description: "dsPropSidePanelFooter" },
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
  usage: "dsDocEmptyStateUsage",
  related: ["skeleton", "alert"],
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
    { name: "title", type: "string (required)", description: "dsPropTitle", required: true },
    { name: "description", type: "string", description: "dsPropEmptyStateDescription" },
    { name: "action", type: "ReactNode", description: "dsPropEmptyStateAction" },
    { name: "inline", type: "boolean", default: "false", description: "dsPropEmptyStateInline" },
    {
      name: "align",
      type: '"start" | "center"',
      default: '"start"',
      description: "dsPropEmptyStateAlign",
    },
    { name: "art", type: "EmptyArtKind", description: "dsPropEmptyStateArt" },
  ],
  guidelines: [{ do: { text: "dsDocEmptyStateDo1" }, dont: { text: "dsDocEmptyStateDont1" } }],
};

function SkeletonPreview() {
  return (
    <div className="w-full max-w-md">
      <SkeletonRegion delayed={false}>
        <div className="flex items-center gap-3" aria-hidden="true">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <SkeletonPageHeader context />
        <SkeletonSection>
          <SkeletonRows rows={2} meta />
        </SkeletonSection>
        <SkeletonProperties rows={3} />
        <SkeletonForm fields={2} />
      </SkeletonRegion>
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
  usage: "dsDocSkeletonUsage",
  related: ["spinner", "empty-state"],
  accessibility: "dsDocSkeletonA11y",
  preview: (
    <Preview>
      <SkeletonPreview />
    </Preview>
  ),
  states: (
    <Preview>
      <ErrorState />
      <div className="w-full max-w-md">
        <SkeletonRecord aside={false} sections={1} />
      </div>
    </Preview>
  ),
  props: [
    { name: "className", type: "string (sets the shape)", description: "dsPropSkeletonClassname" },
    {
      name: "SkeletonRows rows / meta / compact",
      type: "number / boolean / boolean",
      description: "dsPropSkeletonRows",
    },
    {
      name: "SkeletonRegion delayed",
      type: "boolean (default true)",
      description: "dsPropSkeletonDelayed",
    },
  ],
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
  usage: "dsDocTooltipUsage",
  related: ["icon-button", "info-hint"],
  accessibility: "dsDocTooltipA11y",
  preview: (
    <Preview>
      <TooltipDemo />
    </Preview>
  ),
  props: [
    {
      name: "TooltipTrigger asChild",
      type: "boolean",
      description: "dsPropTooltipTooltiptriggerAschild",
    },
    {
      name: "TooltipContent side",
      type: '"top" | "right" | "bottom" | "left"',
      default: '"top"',
      description: "dsPropTooltipTooltipcontentSide",
    },
    {
      name: "delayDuration",
      type: "number",
      default: "500",
      description: "dsPropTooltipDelayduration",
    },
  ],
  guidelines: [{ do: { text: "dsDocTooltipDo1" }, dont: { text: "dsDocTooltipDont1" } }],
};

export const TOAST_DOC: ComponentDoc = {
  purpose: "dsDocToastPurpose",
  usage: "dsDocToastUsage",
  related: ["alert", "alert-modal"],
  accessibility: "dsDocToastA11y",
  preview: (
    <Preview className="block">
      <ToastDemo />
    </Preview>
  ),
  props: [
    {
      name: "toast.success / info / error",
      type: "(title, options?) => void",
      description: "dsPropToastToastSuccessInfoError",
    },
    { name: "options.description", type: "string", description: "dsPropToastOptionsDescription" },
    { name: "options.action", type: "{ label, onClick }", description: "dsPropToastOptionsAction" },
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
  usage: "dsDocPageSectionUsage",
  related: ["surface"],
  accessibility: "dsDocPageSectionA11y",
  preview: (
    <Preview>
      <PageSectionDemo />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)", description: "dsPropTitle", required: true },
    { name: "action", type: "ReactNode", description: "dsPropPageSectionAction" },
    { name: "anchor", type: "string", description: "dsPropPageSectionAnchor" },
    {
      name: "prominent",
      type: "boolean",
      default: "false",
      description: "dsPropPageSectionProminent",
    },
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
  usage: "dsDocSurfaceUsage",
  related: ["page-section"],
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
    {
      name: "padding",
      type: union(SURFACE_PADDINGS),
      default: '"default"',
      description: "dsPropSurfacePadding",
    },
    { name: "Section", type: "<section> landmark", description: "dsPropSurfaceSection" },
    { name: "Surface", type: "<div>", description: "dsPropSurfaceSurface" },
  ],
  guidelines: [{ do: { text: "dsDocSurfaceDo1" }, dont: { text: "dsDocSurfaceDont1" } }],
};
