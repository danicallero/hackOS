"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { StatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { ButtonStateMatrix, VARIANT_LABEL } from "./button-states";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";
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
      default: '"default"',
      description: "dsPropVariant",
    },
    { name: "size", type: union(BUTTON_SIZES), default: '"default"', description: "dsPropSize" },
    { name: "loading", type: "boolean", default: "false", description: "dsPropLoading" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
    { name: "asChild", type: "boolean", default: "false", description: "dsPropAsChild" },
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
  preview: (
    <Preview>
      <IconButtons variant="outline" />
    </Preview>
  ),
  variants: <IconButtonMatrix />,
  states: <IconButtonStates />,
  props: [
    {
      name: "label",
      type: "string (required)",
      description: "dsPropIconButtonLabel",
      required: true,
    },
    {
      name: "variant",
      type: union(BUTTON_VARIANTS),
      default: '"default"',
      description: "dsPropVariant",
    },
    { name: "size", type: '"icon" | "icon-xs"', default: '"icon"', description: "dsPropSize" },
    { name: "loading", type: "boolean", default: "false", description: "dsPropLoading" },
    { name: "asChild", type: "boolean", default: "false", description: "dsPropAsChild" },
  ],
  guidelines: [{ do: { text: "dsDocIconButtonDo1" }, dont: { text: "dsDocIconButtonDont1" } }],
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
  related: ["status-dot", "count-chip", "queue-status-badge"],
  accessibility: "dsDocStatusBadgeA11y",
  preview: (
    <Preview>
      <StatusBadge tone="success">{"Confirmed"}</StatusBadge>
    </Preview>
  ),
  variants: (
    <Preview className="gap-x-6">
      <BadgeRow />
    </Preview>
  ),
  props: [
    {
      name: "tone",
      type: union(TONES),
      default: '"neutral"',
      description: "dsPropStatusBadgeTone",
    },
    { name: "icon", type: "ReactNode", description: "dsPropStatusBadgeIcon" },
    {
      name: "children",
      type: "ReactNode (required)",
      description: "dsPropChildren",
      required: true,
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
      type: "ReactNode (required)",
      description: "dsPropCountChipChildren",
      required: true,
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
  preview: <AlertSamples />,
  props: [
    {
      name: "variant",
      type: union(ALERT_VARIANTS),
      default: '"default"',
      description: "dsPropVariant",
    },
    { name: "AlertTitle", type: "component", description: "dsPropAlertAlerttitle" },
    { name: "AlertDescription", type: "component", description: "dsPropAlertAlertdescription" },
  ],
  guidelines: [{ do: { text: "dsDocAlertDo1" }, dont: { text: "dsDocAlertDont1" } }],
};
