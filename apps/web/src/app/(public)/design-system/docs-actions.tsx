"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { CountChip } from "@/components/common/count-chip";
import { PublicationCell, VisibilityBadge } from "@/components/common/publication-status";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import { ButtonStateMatrix, VARIANT_LABEL } from "./button-states";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  requiredProp,
  textGuideline,
} from "./doc-kit";
import { ALERT_VARIANTS, BUTTON_SIZES, BUTTON_VARIANTS, TONES, union } from "./doc-props";

const TONE_LABEL = {
  neutral: "waiting",
  brand: "saveDraft",
  success: "confirmed",
  warning: "pendingVerification",
  danger: "rejected",
  info: "emailInvitation",
} as const satisfies Record<(typeof TONES)[number], MessageKey>;

const TEXT_SIZES = BUTTON_SIZES.filter((size) => !size.startsWith("icon"));

function ButtonMatrix() {
  const { t } = useLocale();
  return (
    <div className="space-y-3 overflow-x-auto">
      {BUTTON_VARIANTS.map((variant) => (
        <MatrixRow key={variant} label={variant}>
          {TEXT_SIZES.map((size) => (
            <Button key={size} variant={variant} size={size}>
              {t(VARIANT_LABEL[variant])}
            </Button>
          ))}
        </MatrixRow>
      ))}
    </div>
  );
}

function ButtonGuideline({ twoPrimaries }: { twoPrimaries?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <Button>{t("designSystemSampleInvite")}</Button>
      {twoPrimaries && <Button>{t("confirmed")}</Button>}
      <Button variant="outline">{t("cancel")}</Button>
    </>
  );
}

function ButtonPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Button
      variant={values.variant as (typeof BUTTON_VARIANTS)[number]}
      size={values.size as (typeof BUTTON_SIZES)[number]}
      loading={values.loading === true}
      disabled={values.disabled === true}
    >
      {t("designSystemPrimary")}
    </Button>
  );
}

export const BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocButtonPurpose",
  usage: "dsDocButtonUsage",
  variantNotes: [
    { label: "default", text: "dsVariantButtonDefault" },
    { label: "secondary", text: "dsVariantButtonSecondary" },
    { label: "outline", text: "dsVariantButtonOutline" },
    { label: "ghost", text: "dsVariantButtonGhost" },
    { label: "destructive", text: "dsVariantButtonDestructive" },
    { label: "link", text: "dsVariantButtonLink" },
  ],
  related: ["icon-button", "plain-button", "alert-modal"],
  accessibility: "dsDocButtonA11y",
  playground: (values) => <ButtonPlayground values={values} />,
  preview: (
    <Preview>
      <ButtonMatrixPreview />
    </Preview>
  ),
  variants: <ButtonMatrix />,
  states: <ButtonStateMatrix />,
  props: [
    {
      name: "variant",
      type: union(BUTTON_VARIANTS),
      values: BUTTON_VARIANTS,
      default: '"default"',
      description: "dsPropVariant",
    },
    {
      name: "size",
      type: union(BUTTON_SIZES),
      values: TEXT_SIZES,
      default: '"default"',
      description: "dsPropSize",
    },
    { name: "loading", type: "boolean", default: "false", description: "dsPropLoading" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
  ],
  guidelines: [
    {
      do: { text: "dsDocButtonDo1", demo: <ButtonGuideline /> },
      dont: { text: "dsDocButtonDont1", demo: <ButtonGuideline twoPrimaries /> },
    },
  ],
};

function ButtonMatrixPreview() {
  const { t } = useLocale();
  return (
    <>
      <Button>{t("designSystemPrimary")}</Button>
      <Button variant="outline">{t("designSystemOutline")}</Button>
      <Button variant="ghost">{t("designSystemGhost")}</Button>
    </>
  );
}

function IconButtons({ variant }: { variant: "ghost" | "outline" | "secondary" }) {
  const { t } = useLocale();
  return (
    <>
      <IconButton label={t("addAction")} variant={variant}>
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton label={t("addAction")} variant={variant} size="icon-xs">
        <PlusIcon aria-hidden="true" />
      </IconButton>
    </>
  );
}

function IconButtonMatrix() {
  return (
    <div className="space-y-3">
      {(["ghost", "outline", "secondary"] as const).map((variant) => (
        <MatrixRow key={variant} label={variant}>
          <IconButtons variant={variant} />
        </MatrixRow>
      ))}
    </div>
  );
}

function IconButtonStates() {
  const { t } = useLocale();
  return (
    <MatrixRow label="outline">
      <IconButton label={t("addAction")} variant="outline">
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton label={t("addAction")} variant="outline" loading>
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton label={t("addAction")} variant="outline" disabled>
        <PlusIcon aria-hidden="true" />
      </IconButton>
    </MatrixRow>
  );
}

export const ICON_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocIconButtonPurpose",
  usage: "dsDocIconButtonUsage",
  related: ["button", "tooltip"],
  accessibility: "dsDocIconButtonA11y",
  playground: (values) => (
    <IconButton
      label={String(values.label)}
      variant={values.variant as (typeof BUTTON_VARIANTS)[number]}
      size={values.size as "icon" | "icon-xs"}
      loading={values.loading === true}
      disabled={values.disabled === true}
    >
      <PlusIcon aria-hidden="true" />
    </IconButton>
  ),
  preview: (
    <Preview>
      <IconButtons variant="outline" />
    </Preview>
  ),
  variants: <IconButtonMatrix />,
  states: <IconButtonStates />,
  props: [
    { ...requiredProp("label", "string", "dsPropIconButtonLabel"), sample: "addAction" },
    {
      name: "variant",
      type: union(BUTTON_VARIANTS),
      values: BUTTON_VARIANTS,
      default: '"default"',
      description: "dsPropVariant",
    },
    {
      name: "size",
      type: '"icon" | "icon-xs"',
      values: ["icon", "icon-xs"],
      default: '"icon"',
      description: "dsPropSize",
    },
    { name: "loading", type: "boolean", default: "false", description: "dsPropLoading" },
    booleanProp("disabled", "dsPropDisabled"),
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
  ],
  guidelines: [textGuideline("dsDocIconButtonDo1", "dsDocIconButtonDont1")],
};

function BadgeRow() {
  const { t } = useLocale();
  return (
    <>
      {TONES.map((tone) => (
        <StatusBadge key={tone} tone={tone}>
          {t(TONE_LABEL[tone])}
        </StatusBadge>
      ))}
    </>
  );
}

const QUEUE_STATUSES = [
  "waiting",
  "called",
  "in_room",
  "presenting",
  "completed",
  "disqualified",
] as const satisfies readonly QueueStatus[];

/** Each domain owns its words and tones; all of them render `StatusBadge`. */
function DomainBadges() {
  return (
    <div className="w-full space-y-3">
      <MatrixRow label="QueueStatusBadge">
        {QUEUE_STATUSES.map((status) => (
          <QueueStatusBadge key={status} status={status} />
        ))}
      </MatrixRow>
      <MatrixRow label="ReviewStatusBadge">
        <ReviewStatusBadge status={null} />
        <ReviewStatusBadge status="draft" />
        <ReviewStatusBadge status="submitted" score={8} />
      </MatrixRow>
      <MatrixRow label="VisibilityBadge">
        <VisibilityBadge visibility="visible" />
        <VisibilityBadge visibility="hidden" />
      </MatrixRow>
      <MatrixRow label="PublicationCell">
        <PublicationCell visibility="hidden" availableFrom="2027-02-12T10:00:00Z" />
      </MatrixRow>
    </div>
  );
}

export const STATUS_BADGE_DOC: ComponentDoc = {
  purpose: "dsDocStatusBadgePurpose",
  usage: "dsDocStatusBadgeUsage",
  variantNotes: [
    { label: "neutral", text: "dsVariantStatusBadgeNeutral" },
    { label: "brand", text: "dsVariantStatusBadgeBrand" },
    { label: "success", text: "dsVariantStatusBadgeSuccess" },
    { label: "warning", text: "dsVariantStatusBadgeWarning" },
    { label: "danger", text: "dsVariantStatusBadgeDanger" },
    { label: "info", text: "dsVariantStatusBadgeInfo" },
  ],
  related: ["count-chip"],
  accessibility: "dsDocStatusBadgeA11y",
  playground: (values) => (
    <StatusBadge tone={values.tone as (typeof TONES)[number]}>{values.children}</StatusBadge>
  ),
  preview: (
    <Preview>
      <StatusBadge tone="success">{"Confirmed"}</StatusBadge>
    </Preview>
  ),
  variants: (
    <>
      <Preview className="gap-x-6">
        <BadgeRow />
      </Preview>
      <Preview className="block">
        <DomainBadges />
      </Preview>
    </>
  ),
  props: [
    {
      name: "tone",
      type: union(TONES),
      values: TONES,
      default: '"neutral"',
      description: "dsPropStatusBadgeTone",
    },
    { name: "icon", type: "ReactNode", description: "dsPropStatusBadgeIcon" },
    { ...requiredProp("children", "ReactNode", "dsPropChildren"), sample: "confirmed" },
    requiredProp("QueueStatusBadge status", "QueueStatus | string", "dsPropQueueStatusStatus"),
    requiredProp(
      "ReviewStatusBadge status",
      '"draft" | "submitted" | null',
      "dsPropReviewStatusStatus",
    ),
    {
      name: "ReviewStatusBadge score",
      type: "number | null",
      description: "dsPropReviewStatusScore",
    },
    requiredProp(
      "VisibilityBadge visibility",
      '"visible" | "hidden"',
      "dsPropPublicationStatusVisibility",
    ),
    {
      name: "VisibilityBadge availableFrom",
      type: "ISO date | null",
      description: "dsPropPublicationStatusFrom",
    },
  ],
  guidelines: [
    {
      do: {
        text: "dsDocStatusBadgeDo1",
        demo: <StatusBadge tone="warning">{"Pending"}</StatusBadge>,
      },
      dont: {
        text: "dsDocStatusBadgeDont1",
        demo: <StatusBadge tone="danger">{"New"}</StatusBadge>,
      },
    },
  ],
};

export const COUNT_CHIP_DOC: ComponentDoc = {
  purpose: "dsDocCountChipPurpose",
  usage: "dsDocCountChipUsage",
  related: ["status-badge", "underline-nav"],
  accessibility: "dsDocCountChipA11y",
  preview: (
    <Preview>
      <CountChip>12</CountChip>
    </Preview>
  ),
  variants: (
    <Preview>
      {[1, 12, 128].map((count) => (
        <CountChip key={count}>{count}</CountChip>
      ))}
    </Preview>
  ),
  props: [
    {
      name: "children",
      type: "ReactNode",
      description: "dsPropCountChipChildren",
    },
    { name: "className", type: "string", description: "dsPropClassName" },
  ],
};

function AlertSamples() {
  const { t } = useLocale();
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {ALERT_VARIANTS.map((variant) => (
        <Alert key={variant} variant={variant}>
          <AlertTitle>{variant}</AlertTitle>
          <AlertDescription>{t("surfaceDecisionHelp")}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

function AlertPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Alert variant={values.variant as (typeof ALERT_VARIANTS)[number]}>
      <AlertTitle>{t("couldNotLoadPeople")}</AlertTitle>
      <AlertDescription>{t("surfaceDecisionHelp")}</AlertDescription>
    </Alert>
  );
}

export const ALERT_DOC: ComponentDoc = {
  purpose: "dsDocAlertPurpose",
  usage: "dsDocAlertUsage",
  variantNotes: [
    { label: "default", text: "dsVariantAlertDefault" },
    { label: "destructive", text: "dsVariantAlertDestructive" },
    { label: "warning", text: "dsVariantAlertWarning" },
    { label: "success", text: "dsVariantAlertSuccess" },
  ],
  related: ["toast", "alert-modal", "empty-state"],
  accessibility: "dsDocAlertA11y",
  playground: (values) => <AlertPlayground values={values} />,
  preview: <AlertSamples />,
  props: [
    {
      name: "variant",
      type: union(ALERT_VARIANTS),
      values: ALERT_VARIANTS,
      default: '"default"',
      description: "dsPropVariant",
    },
    { name: "AlertTitle", type: "component", description: "dsPropAlertAlerttitle" },
    { name: "AlertDescription", type: "component", description: "dsPropAlertAlertdescription" },
  ],
  guidelines: [textGuideline("dsDocAlertDo1", "dsDocAlertDont1")],
};
