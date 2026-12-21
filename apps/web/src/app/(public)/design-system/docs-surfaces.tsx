"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SkeletonQrCode } from "@/components/common/qr-code";
import {
  SkeletonCardGrid,
  SkeletonCell,
  SkeletonChartPanel,
  SkeletonForm,
  SkeletonIdentity,
  SkeletonInline,
  SkeletonKpiStrip,
  SkeletonPage,
  SkeletonPageHeader,
  SkeletonProperties,
  SkeletonRecord,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
  SkeletonTile,
  SkeletonToolbar,
} from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";
import { EDITOR_SIZES, MODAL_SIZES, SURFACE_PADDINGS, union } from "./doc-props";
import {
  ConfirmationModal,
  DecisionModal,
  EditorTrigger,
  InlineConfirmationDemo,
  ToastDemo,
} from "./overlay-demos";

function ModalSizes() {
  return (
    <div className="flex flex-wrap gap-3">
      {MODAL_SIZES.map((size) => (
        <Modal
          key={size}
          size={size}
          title={size}
          description="Sample"
          trigger={<Button variant="outline">{size}</Button>}
          footer={<Button>{"Done"}</Button>}
        >
          <p className="text-sm">{size}</p>
        </Modal>
      ))}
    </div>
  );
}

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
  variants: (
    <Preview>
      <ModalSizes />
    </Preview>
  ),
  props: [
    { name: "title", type: "string (required)", description: "dsPropTitle", required: true },
    { name: "size", type: union(MODAL_SIZES), default: '"md"', description: "dsPropModalSize" },
    { name: "open / onOpenChange", type: "controlled", description: "dsPropModalOpenOnopenchange" },
    { name: "trigger", type: "ReactNode", description: "dsPropModalTrigger" },
    { name: "footer", type: "ReactNode", description: "dsPropModalFooter" },
    { name: "icon", type: "Icon", description: "dsPropModalIcon" },
    { name: "description", type: "string", description: "dsPropModalDescription" },
    {
      name: "headerActions / headerNavigation",
      type: "ReactNode",
      description: "dsPropModalHeaderSlots",
    },
    {
      name: "floatingContent / floatingFocus",
      type: "ReactNode / boolean",
      description: "dsPropModalFloating",
    },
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
      <InlineConfirmationDemo />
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
      name: "confirmDisabled",
      type: "boolean",
      default: "false",
      description: "dsPropAlertModalConfirmDisabled",
    },
    {
      name: "autoClose",
      type: "boolean",
      default: "false",
      description: "dsPropAlertModalAutoClose",
    },
    { name: "trigger / children", type: "ReactNode", description: "dsPropAlertModalTrigger" },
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
      type: "controlled",
      description: "dsPropSidePanelOpenOnopenchange",
    },
    { name: "footer", type: "ReactNode", description: "dsPropSidePanelFooter" },
    { name: "description / icon", type: "string / Icon", description: "dsPropSidePanelHeader" },
    {
      name: "openHeader",
      type: "boolean",
      default: "false",
      description: "dsPropSidePanelOpenHeader",
    },
    {
      name: "back",
      type: "{ onClick; label }",
      description: "dsPropSidePanelBack",
    },
    { name: "trigger / bodyRef", type: "ReactNode / Ref", description: "dsPropSidePanelTrigger" },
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

function SkeletonDashboardPreview() {
  return (
    <div className="w-full max-w-3xl">
      <SkeletonRegion delayed={false}>
        <SkeletonToolbar filters={2} />
        <SkeletonKpiStrip items={4} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SkeletonChartPanel />
          <SkeletonChartPanel />
        </div>
        <SkeletonCardGrid cards={2} className="grid gap-6 sm:grid-cols-2" />
      </SkeletonRegion>
    </div>
  );
}

function SkeletonPartsPreview() {
  return (
    <div className="w-full max-w-md">
      <SkeletonRegion delayed={false}>
        <SkeletonIdentity />
        <SkeletonSection prominent>
          <SkeletonRows rows={2} compact trailing framed />
        </SkeletonSection>
        <p className="text-sm">
          <SkeletonInline />
        </p>
        <div className="flex items-start gap-6">
          <SkeletonTile avatar="size-16" />
          <SkeletonQrCode />
        </div>
        <div className="h-10 w-48">
          <SkeletonCell meta />
        </div>
      </SkeletonRegion>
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
      <SkeletonDashboardPreview />
      <SkeletonPartsPreview />
      <div className="w-full max-w-md">
        <SkeletonPage width="reading" rows={2} />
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
      name: "SkeletonRows trailing / framed",
      type: "boolean / boolean",
      description: "dsPropSkeletonRowsEnds",
    },
    {
      name: "SkeletonSection prominent",
      type: "boolean",
      description: "dsPropSkeletonSectionProminent",
    },
    {
      name: "SkeletonKpiStrip items / SkeletonCardGrid cards",
      type: "number / number",
      description: "dsPropSkeletonDashboard",
    },
    {
      name: "SkeletonPage width / context / toolbar / rows / meta",
      type: "layout width / boolean / boolean / number / boolean",
      description: "dsPropSkeletonPage",
    },
    {
      name: "SkeletonIdentity avatar / lines, SkeletonTile avatar",
      type: "string (the real avatar's size classes) / 2 | 3",
      description: "dsPropSkeletonIdentity",
      required: true,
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
      type: "(title, options?) => string",
      description: "dsPropToastToastSuccessInfoError",
    },
    {
      name: "toast.warning / loading / promise / dismiss",
      type: "functions",
      description: "dsPropToastOther",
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

function RowVariants() {
  return (
    <div className="w-full max-w-md space-y-4">
      <MatrixRow label="href">
        <RowList>
          <PageRow href="#row" title="Opens a record" subtitle="With a chevron" />
          <PageRow href={null} title="Static row" trailing="12" />
        </RowList>
      </MatrixRow>
      <MatrixRow label="compact · live">
        <RowList>
          <PageRow href={null} compact title="Belongs to the row above" />
          <PageRow href={null} live title="Room 2" subtitle="Running late" />
        </RowList>
      </MatrixRow>
      <MatrixRow label="prominent">
        <PageRow href={null} prominent title="Heads a long record" />
      </MatrixRow>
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
  variants: (
    <Preview className="block">
      <RowVariants />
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
    {
      name: "PageRow href / leading / trailing",
      type: "string | null / ReactNode",
      description: "dsPropPageRowSlots",
      required: true,
    },
    {
      name: "PageRow compact / live / prominent",
      type: "boolean",
      description: "dsPropPageRowStates",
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
      <Surface as="section" aria-label="Section" className="text-sm">
        {'as="section"'}
      </Surface>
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
    { name: "as", type: '"div" | "section"', default: '"div"', description: "dsPropSurfaceAs" },
  ],
  guidelines: [{ do: { text: "dsDocSurfaceDo1" }, dont: { text: "dsDocSurfaceDont1" } }],
};
