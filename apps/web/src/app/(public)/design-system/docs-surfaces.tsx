"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { useState } from "react";
import { Celebration } from "@/components/common/celebration";
import { ContextualError } from "@/components/common/contextual-error";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { OutcomePanel } from "@/components/common/outcome-panel";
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
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  Preview,
  requiredProp,
  textGuideline,
} from "./doc-kit";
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
    requiredProp("title", "string (required)", "dsPropTitle"),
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
  guidelines: [textGuideline("dsDocModalDo1", "dsDocModalDont1")],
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
    requiredProp("title / description", "string (required)", "dsPropAlertModalTitleDescription"),
    requiredProp(
      "cancelLabel / confirmLabel",
      "string (required)",
      "dsPropAlertModalCancellabelConfirmlabel",
    ),
    requiredProp("onConfirm", "() => void (required)", "dsPropAlertModalOnconfirm"),
    booleanProp("destructive", "dsPropAlertModalDestructive"),
    booleanProp("pending", "dsPropAlertModalPending"),
    booleanProp("confirmDisabled", "dsPropAlertModalConfirmDisabled"),
    booleanProp("autoClose", "dsPropAlertModalAutoClose"),
    { name: "trigger / children", type: "ReactNode", description: "dsPropAlertModalTrigger" },
    booleanProp("reverseActions", "dsPropAlertModalReverseactions"),
  ],
  guidelines: [textGuideline("dsDocAlertModalDo1", "dsDocAlertModalDont1")],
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
    requiredProp("title", "string (required)", "dsPropTitle"),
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
    booleanProp("openHeader", "dsPropSidePanelOpenHeader"),
    {
      name: "back",
      type: "{ onClick; label }",
      description: "dsPropSidePanelBack",
    },
    { name: "trigger / bodyRef", type: "ReactNode / Ref", description: "dsPropSidePanelTrigger" },
  ],
  guidelines: [textGuideline("dsDocSidePanelEditorDo1", "dsDocSidePanelEditorDont1")],
};

function SectionEmpties() {
  const { t } = useLocale();
  return (
    <div className="grid w-full gap-8 md:grid-cols-2">
      <EmptyState
        inline
        art="people"
        title={t("designSystemSampleEmpty")}
        action={<Button>{t("designSystemSampleInvite")}</Button>}
      />
      <LoadFailure title={t("couldNotLoadPeople")} error={null} onRetry={() => undefined} />
      <EmptyLine className="md:col-span-2">{t("noMatches")}</EmptyLine>
    </div>
  );
}

function PageEmpty() {
  const { t } = useLocale();
  return (
    <EmptyState
      art="search"
      title={t("noResultsLabel")}
      action={<Button variant="outline">{t("clearFilters")}</Button>}
    />
  );
}

export const EMPTY_STATE_DOC: ComponentDoc = {
  purpose: "dsDocEmptyStatePurpose",
  usage: "dsDocEmptyStateUsage",
  related: ["skeleton", "alert"],
  accessibility: "dsDocEmptyStateA11y",
  preview: (
    <Preview>
      <PageEmpty />
    </Preview>
  ),
  variants: (
    <Preview>
      <SectionEmpties />
    </Preview>
  ),
  props: [
    requiredProp("title", "string (required)", "dsPropTitle"),
    { name: "description", type: "string", description: "dsPropEmptyStateDescription" },
    { name: "action", type: "ReactNode", description: "dsPropEmptyStateAction" },
    booleanProp("inline", "dsPropEmptyStateInline"),
    {
      name: "art",
      type: "EmptyArtKind (required)",
      description: "dsPropEmptyStateArt",
      required: true,
    },
  ],
  guidelines: [textGuideline("dsDocEmptyStateDo1", "dsDocEmptyStateDont1")],
};

function OutcomePanelPreview() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-4">
      <OutcomePanel title={t("youreInConfirmTitle")} description={t("youreInConfirmDesc")}>
        <Button>{t("confirmPlace")}</Button>
      </OutcomePanel>
      <OutcomePanel art="sad" title={t("applicationRejectedTitle")} />
    </div>
  );
}

export const OUTCOME_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocOutcomePanelPurpose",
  usage: "dsDocOutcomePanelUsage",
  related: ["empty-state", "alert"],
  accessibility: "dsDocOutcomePanelA11y",
  preview: (
    <Preview>
      <OutcomePanelPreview />
    </Preview>
  ),
  props: [
    requiredProp("title", "string (required)", "dsPropTitle"),
    {
      name: "art",
      type: '"party" | "gift" | "sad" | "goodbye" | "queue" | "clock" | "inbox"',
      default: '"party"',
      description: "dsPropEmptyStateArt",
    },
    { name: "description", type: "string", description: "dsPropOutcomePanelDescription" },
    { name: "children", type: "ReactNode", description: "dsPropOutcomePanelChildren" },
  ],
  guidelines: [textGuideline("dsDocOutcomePanelDo1", "dsDocOutcomePanelDont1")],
};

function CelebrationPreview() {
  const { t } = useLocale();
  const [open, setOpen] = useState<"party" | "project" | "application" | null>(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setOpen("project")}>{t("projectSubmitCta")}</Button>
      <Button variant="outline" onClick={() => setOpen("application")}>
        {t("submitApplication")}
      </Button>
      <Button variant="outline" onClick={() => setOpen("party")}>
        {t("confirmPlace")}
      </Button>
      {open === "party" && (
        <Celebration title={t("placeConfirmedSeeYou")} onDone={() => setOpen(null)} />
      )}
      {open === "project" && (
        <Celebration art="ship" title={t("projectSubmittedTitle")} onDone={() => setOpen(null)} />
      )}
      {open === "application" && (
        <Celebration
          art="ship"
          title={t("applicationSubmittedTitle")}
          description={t("applicationSubmittedShore")}
          onDone={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export const CELEBRATION_DOC: ComponentDoc = {
  purpose: "dsDocCelebrationPurpose",
  usage: "dsDocCelebrationUsage",
  related: ["outcome-panel", "toast"],
  accessibility: "dsDocCelebrationA11y",
  preview: (
    <Preview>
      <CelebrationPreview />
    </Preview>
  ),
  props: [
    requiredProp("title", "string (required)", "dsPropTitle"),
    {
      name: "art",
      type: '"party" | "ship"',
      default: '"party"',
      description: "dsPropEmptyStateArt",
    },
    { name: "description", type: "string", description: "dsPropCelebrationDescription" },
    requiredProp("onDone", "() => void (required)", "dsPropCelebrationOnDone"),
  ],
  guidelines: [textGuideline("dsDocCelebrationDo1", "dsDocCelebrationDont1")],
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
        error={null}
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
    requiredProp(
      "SkeletonIdentity avatar / lines, SkeletonTile avatar",
      "string (the real avatar's size classes) / 2 | 3",
      "dsPropSkeletonIdentity",
    ),
    {
      name: "SkeletonRegion delayed",
      type: "boolean (default true)",
      description: "dsPropSkeletonDelayed",
    },
  ],
  guidelines: [textGuideline("dsDocSkeletonDo1", "dsDocSkeletonDont1")],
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
  guidelines: [textGuideline("dsDocTooltipDo1", "dsDocTooltipDont1")],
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
  guidelines: [textGuideline("dsDocToastDo1", "dsDocToastDont1")],
};

function PageSectionDemo() {
  const { t } = useLocale();
  const [adding, setAdding] = useState(false);
  return (
    <div className="w-full max-w-xl">
      <PageSection
        prominent
        title={t("projects")}
        action={
          <DisclosureButton open={adding} controls="ds-section-add" onOpenChange={setAdding}>
            {t("addAction")}
          </DisclosureButton>
        }
      >
        {adding && <Input id="ds-section-add" aria-label={t("name")} />}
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
      <MatrixRow label="compact, live">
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
    requiredProp("title", "string (required)", "dsPropTitle"),
    { name: "action", type: "ReactNode", description: "dsPropPageSectionAction" },
    { name: "anchor", type: "string", description: "dsPropPageSectionAnchor" },
    booleanProp("prominent", "dsPropPageSectionProminent"),
    requiredProp(
      "PageRow href / leading / trailing",
      "string | null / ReactNode",
      "dsPropPageRowSlots",
    ),
    {
      name: "PageRow compact / live / prominent",
      type: "boolean",
      description: "dsPropPageRowStates",
    },
  ],
  guidelines: [textGuideline("dsDocPageSectionDo1", "dsDocPageSectionDont1")],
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
  guidelines: [textGuideline("dsDocSurfaceDo1", "dsDocSurfaceDont1")],
};
