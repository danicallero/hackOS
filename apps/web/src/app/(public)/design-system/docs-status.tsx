"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import type { ReactNode } from "react";
import { CountChip } from "@/components/common/count-chip";
import { EMPTY_ART_KINDS, type EmptyArtKind } from "@/components/common/empty-art";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { PublicationCell, VisibilityBadge } from "@/components/common/publication-status";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { QueueStatus } from "@/lib/queue";
import {
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { ALERT_VARIANTS, TONES, union } from "./doc-props";
import { designSystemHref } from "./samples";

const TONE_LABEL = {
  neutral: "queueStatusWaiting",
  brand: "queueStatusPresenting",
  success: "confirmed",
  warning: "pendingVerification",
  danger: "queueStatusDisqualified",
  info: "challengeReviewDraft",
} as const satisfies Record<(typeof TONES)[number], MessageKey>;

const QUEUE_STATUSES = [
  "waiting",
  "called",
  "in_room",
  "presenting",
  "completed",
  "disqualified",
] as const satisfies readonly QueueStatus[];

/** Far enough ahead to stay scheduled. */
const REVEAL_DATE = "2099-02-12T10:00:00Z";

/** Each domain owns its words and tones; all of them render `StatusBadge`. */
function BadgeVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {TONES.map((tone) => (
        <MatrixRow key={tone} label={tone}>
          <StatusBadge tone={tone}>{t(TONE_LABEL[tone])}</StatusBadge>
        </MatrixRow>
      ))}
      <MatrixRow label="icon">
        <StatusBadge tone="warning" icon={<ClockIcon aria-hidden="true" />}>
          {t("pendingVerification")}
        </StatusBadge>
      </MatrixRow>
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
        <VisibilityBadge visibility="hidden" availableFrom={REVEAL_DATE} />
      </MatrixRow>
      <MatrixRow label="PublicationCell">
        <PublicationCell visibility="hidden" availableFrom={REVEAL_DATE} />
      </MatrixRow>
    </Preview>
  );
}

function BadgeLine({ badge }: { badge?: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="type-label">{"Ada Lovelace"}</span>
      {badge}
    </p>
  );
}

function BadgePreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <BadgeLine badge={<StatusBadge tone="success">{t("confirmed")}</StatusBadge>} />
    </Preview>
  );
}

function BadgeGuideline({ metadata }: { metadata?: boolean }) {
  const { t } = useLocale();
  return (
    <BadgeLine
      badge={
        metadata ? (
          <StatusBadge tone="info">{t("designSystemSampleVolunteer")}</StatusBadge>
        ) : (
          <StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>
        )
      }
    />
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
  related: ["count-chip", "connection-indicator"],
  accessibility: "dsDocStatusBadgeA11y",
  playground: (values) => (
    <StatusBadge tone={values.tone as (typeof TONES)[number]}>{values.children}</StatusBadge>
  ),
  preview: <BadgePreview />,
  variants: <BadgeVariants />,
  props: [
    {
      name: "tone",
      type: union(TONES),
      values: TONES,
      default: '"neutral"',
      description: "dsPropStatusBadgeTone",
    },
    prop("icon", "ReactNode", "dsPropStatusBadgeIcon"),
    {
      ...requiredProp("children", "ReactNode", "dsPropStatusBadgeChildren"),
      sample: "queueStatusWaiting",
    },
    prop("className", "string", "dsPropClassName"),
    requiredProp("QueueStatusBadge status", "QueueStatus | string", "dsPropQueueStatusStatus"),
    requiredProp(
      "ReviewStatusBadge status",
      '"draft" | "submitted" | null',
      "dsPropReviewStatusStatus",
    ),
    prop("ReviewStatusBadge score", "number | null", "dsPropReviewStatusScore"),
    requiredProp(
      "VisibilityBadge visibility",
      '"visible" | "hidden"',
      "dsPropPublicationStatusVisibility",
    ),
    prop(
      "VisibilityBadge availableFrom",
      "string (ISO date) | null",
      "dsPropPublicationStatusFrom",
    ),
    requiredProp(
      "PublicationCell visibility",
      '"visible" | "hidden"',
      "dsPropPublicationStatusVisibility",
    ),
    requiredProp(
      "PublicationCell availableFrom",
      "string (ISO date) | null",
      "dsPropPublicationStatusFrom",
    ),
  ],
  guidelines: [
    {
      do: { text: "dsDocStatusBadgeDo1", demo: <BadgeGuideline /> },
      dont: { text: "dsDocStatusBadgeDont1", demo: <BadgeGuideline metadata /> },
    },
  ],
};

function CountHeading({ count }: { count: number }) {
  const { t } = useLocale();
  return (
    <p className="heading-pair type-section-title">
      {t("rooms")}
      <CountChip>{count}</CountChip>
    </p>
  );
}

function CountVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      <MatrixRow label="1, 12, 128">
        {[1, 12, 128].map((count) => (
          <CountHeading key={count} count={count} />
        ))}
      </MatrixRow>
      <MatrixRow label="UnderlineNav">
        <div className="w-full min-w-0">
          <UnderlineNav
            label={t("judging")}
            items={[
              { label: t("rooms"), href: designSystemHref("count-chip"), current: true, count: 4 },
              { label: t("projects"), href: designSystemHref("underline-nav"), current: false },
            ]}
          />
        </div>
      </MatrixRow>
    </Preview>
  );
}

function CountGuideline({ sentence }: { sentence?: boolean }) {
  const { t } = useLocale();
  return (
    <p className="heading-pair type-section-title">
      {t(sentence ? "designSystemSampleCountSentence" : "judgingQueue")}
      {!sentence && <CountChip>{4}</CountChip>}
    </p>
  );
}

export const COUNT_CHIP_DOC: ComponentDoc = {
  purpose: "dsDocCountChipPurpose",
  usage: "dsDocCountChipUsage",
  related: ["status-badge", "underline-nav", "page-header"],
  accessibility: "dsDocCountChipA11y",
  preview: (
    <Preview>
      <CountHeading count={12} />
    </Preview>
  ),
  variants: <CountVariants />,
  props: [
    prop("children", "ReactNode", "dsPropCountChipChildren"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCountChipDo1", demo: <CountGuideline /> },
      dont: { text: "dsDocCountChipDont1", demo: <CountGuideline sentence /> },
    },
  ],
};

/** One message the app really shows for each variant. */
function SampleAlert({ variant }: { variant: (typeof ALERT_VARIANTS)[number] }) {
  const { t } = useLocale();
  if (variant === "destructive")
    return (
      <Alert variant="destructive">
        <WarningCircleIcon aria-hidden="true" />
        <AlertTitle>{t("resetJudgingDataWarning")}</AlertTitle>
        <AlertDescription>{t("resetJudgingDataUseOnlyWhenNeeded")}</AlertDescription>
      </Alert>
    );
  if (variant === "warning")
    return (
      <Alert variant="warning" role="status">
        <WarningIcon aria-hidden="true" />
        <AlertTitle>{t("waitlistFormTitle")}</AlertTitle>
        <AlertDescription>{t("waitlistFormDesc")}</AlertDescription>
      </Alert>
    );
  if (variant === "success")
    return (
      <Alert variant="success">
        <CheckCircleIcon aria-hidden="true" />
        <AlertDescription>
          {t("applicationSubmissionNoticeDecision", { sender: "hello@example.com" })}
        </AlertDescription>
      </Alert>
    );
  return (
    <Alert>
      <XCircleIcon aria-hidden="true" />
      <AlertTitle>{t("declinedThisPlaceTitle")}</AlertTitle>
      <AlertDescription>{t("declinedThisPlaceDesc")}</AlertDescription>
    </Alert>
  );
}

function AlertPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Alert variant={values.variant as (typeof ALERT_VARIANTS)[number]}>
      <AlertTitle>{t("confirmationExpiredTitle")}</AlertTitle>
      <AlertDescription>{t("confirmationExpiredDesc")}</AlertDescription>
    </Alert>
  );
}

function AlertGuideline({ repeats }: { repeats?: boolean }) {
  const { t } = useLocale();
  return (
    <Alert>
      <AlertTitle>{t("declinedThisPlaceTitle")}</AlertTitle>
      <AlertDescription>
        {t(repeats ? "declinedThisPlaceTitle" : "declinedThisPlaceDesc")}
      </AlertDescription>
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
  related: ["contextual-error", "outcome-panel", "toast", "alert-modal", "shell-banner"],
  accessibility: "dsDocAlertA11y",
  playground: (values) => <AlertPlayground values={values} />,
  preview: (
    <Preview>
      <SampleAlert variant="warning" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-4">
      {ALERT_VARIANTS.map((variant) => (
        <MatrixRow key={variant} label={variant}>
          <SampleAlert variant={variant} />
        </MatrixRow>
      ))}
    </Preview>
  ),
  props: [
    {
      name: "variant",
      type: union(ALERT_VARIANTS),
      values: ALERT_VARIANTS,
      default: '"default"',
      description: "dsPropAlertVariant",
    },
    prop("role", '"alert" | "status" | "none"', "dsPropAlertRole"),
    prop("children", "ReactNode", "dsPropAlertChildren"),
    prop("className", "string", "dsPropClassName"),
    prop("AlertTitle children", "ReactNode", "dsPropAlertAlerttitle"),
    prop("AlertDescription children", "ReactNode", "dsPropAlertAlertdescription"),
  ],
  guidelines: [
    {
      do: { text: "dsDocAlertDo1", demo: <AlertGuideline /> },
      dont: { text: "dsDocAlertDont1", demo: <AlertGuideline repeats /> },
    },
  ],
};

function NoRooms({ crowded }: { crowded?: boolean }) {
  const { t } = useLocale();
  return (
    <EmptyState
      inline
      art="folder"
      title={t("noRoomsYet")}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button>{t("createRoom")}</Button>
          {crowded && <Button>{t("clearFilters")}</Button>}
        </div>
      }
    />
  );
}

function EmptyPreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <EmptyState
        art="search"
        title={t("noResultsLabel")}
        action={<Button variant="outline">{t("clearFilters")}</Button>}
      />
    </Preview>
  );
}

function EmptyVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="inline">
        <NoRooms />
      </MatrixRow>
      <MatrixRow label="description">
        <EmptyState
          inline
          art="shield"
          title={t("declinedThisPlaceTitle")}
          description={t("declinedThisPlaceDesc")}
        />
      </MatrixRow>
      <MatrixRow label="EmptyLine">
        <EmptyLine className="w-full">{t("noMatches")}</EmptyLine>
      </MatrixRow>
    </Preview>
  );
}

export const EMPTY_STATE_DOC: ComponentDoc = {
  purpose: "dsDocEmptyStatePurpose",
  usage: "dsDocEmptyStateUsage",
  related: ["load-failure", "skeleton", "outcome-panel", "illustrations"],
  accessibility: "dsDocEmptyStateA11y",
  playground: (values) => (
    <EmptyState
      title={String(values.title)}
      description={String(values.description)}
      art={values.art as EmptyArtKind}
      inline={values.inline === true}
    />
  ),
  preview: <EmptyPreview />,
  variants: <EmptyVariants />,
  props: [
    {
      ...requiredProp("title", "string", "dsPropEmptyStateTitle"),
      sample: "declinedThisPlaceTitle",
    },
    {
      ...requiredProp("art", "EmptyArtKind", "dsPropEmptyStateArt"),
      values: EMPTY_ART_KINDS,
    },
    {
      name: "description",
      type: "string",
      description: "dsPropEmptyStateDescription",
      sample: "declinedThisPlaceDesc",
    },
    prop("action", "ReactNode", "dsPropEmptyStateAction"),
    prop("inline", "boolean", "dsPropEmptyStateInline"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("EmptyLine children", "string", "dsPropEmptyLineChildren"),
    prop("EmptyLine className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocEmptyStateDo1", demo: <NoRooms /> },
      dont: { text: "dsDocEmptyStateDont1", demo: <NoRooms crowded /> },
    },
  ],
};
