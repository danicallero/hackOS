"use client";

import { ConnectionIndicator } from "@/components/common/live-bar";
import { PublicationCell, VisibilityBadge } from "@/components/common/publication-status";
import { QueueStatusBadge, QueueStatusDot } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusDot } from "@/components/common/status-dot";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview, requiredProp, textGuideline } from "./doc-kit";
import { TONES } from "./doc-props";

function StatusDotDemo() {
  const { t } = useLocale();
  return (
    <div className="space-y-2">
      {TONES.map((tone) => (
        <MatrixRow key={tone} label={tone}>
          <StatusDot tone={tone}>{t("designSystemSampleStatus")}</StatusDot>
        </MatrixRow>
      ))}
    </div>
  );
}

export const STATUS_DOT_DOC: ComponentDoc = {
  purpose: "dsDocStatusDotPurpose",
  usage: "dsDocStatusDotUsage",
  accessibility: "dsDocStatusDotA11y",
  preview: (
    <Preview>
      <StatusDot tone="success">{"Confirmed"}</StatusDot>
      <StatusDot tone="warning">{"Pending"}</StatusDot>
      <StatusDot tone="neutral">{"Waiting"}</StatusDot>
    </Preview>
  ),
  variants: <StatusDotDemo />,
  props: [
    requiredProp("tone", "Tone", "dsPropStatusDotTone"),
    { name: "icon", type: "ReactNode", description: "dsPropStatusDotIcon" },
    requiredProp("children", "ReactNode", "dsPropChildren"),
  ],
  guidelines: [textGuideline("dsDocStatusDotDo1", "dsDocStatusDotDont1")],
  related: ["status-badge", "queue-status-badge"],
};

const QUEUE_STATUSES = ["waiting", "called", "in_room", "evaluated", "skipped"] as const;

function QueueDemo() {
  return (
    <div className="space-y-3">
      <MatrixRow label="Badge">
        {QUEUE_STATUSES.map((status) => (
          <QueueStatusBadge key={status} status={status} />
        ))}
      </MatrixRow>
      <MatrixRow label="Dot">
        {QUEUE_STATUSES.map((status) => (
          <QueueStatusDot key={status} status={status} />
        ))}
      </MatrixRow>
    </div>
  );
}

export const QUEUE_STATUS_DOC: ComponentDoc = {
  purpose: "dsDocQueueStatusPurpose",
  usage: "dsDocQueueStatusUsage",
  accessibility: "dsDocQueueStatusA11y",
  preview: (
    <Preview className="block">
      <QueueDemo />
    </Preview>
  ),
  props: [
    requiredProp("status", "QueueStatus | string", "dsPropQueueStatusStatus"),
    {
      name: "QueueStatusDot label / tone",
      type: "string / Tone",
      description: "dsPropQueueStatusLabel",
    },
  ],
  related: ["status-badge", "status-dot"],
};

export const REVIEW_STATUS_DOC: ComponentDoc = {
  purpose: "dsDocReviewStatusPurpose",
  usage: "dsDocReviewStatusUsage",
  accessibility: "dsDocReviewStatusA11y",
  preview: (
    <Preview>
      <ReviewStatusBadge status={null} />
      <ReviewStatusBadge status="draft" />
      <ReviewStatusBadge status="submitted" score={8} />
    </Preview>
  ),
  props: [
    requiredProp("status", '"draft" | "submitted" | null', "dsPropReviewStatusStatus"),
    { name: "score", type: "number | null", description: "dsPropReviewStatusScore" },
  ],
  related: ["status-badge"],
};

export const PUBLICATION_STATUS_DOC: ComponentDoc = {
  purpose: "dsDocPublicationStatusPurpose",
  usage: "dsDocPublicationStatusUsage",
  accessibility: "dsDocPublicationStatusA11y",
  preview: (
    <Preview>
      <VisibilityBadge visibility="visible" />
      <VisibilityBadge visibility="hidden" />
      <PublicationCell visibility="hidden" availableFrom="2027-02-12T10:00:00Z" />
    </Preview>
  ),
  props: [
    requiredProp("visibility", '"visible" | "hidden"', "dsPropPublicationStatusVisibility"),
    { name: "availableFrom", type: "ISO date | null", description: "dsPropPublicationStatusFrom" },
  ],
  related: ["status-badge", "switch"],
};

export const SPINNER_DOC: ComponentDoc = {
  purpose: "dsDocSpinnerPurpose",
  usage: "dsDocSpinnerUsage",
  accessibility: "dsDocSpinnerA11y",
  preview: (
    <Preview>
      <Spinner />
      <Spinner className="size-6" />
    </Preview>
  ),
  props: [{ name: "className", type: "string", description: "dsPropSpinnerClassname" }],
  related: ["skeleton", "button"],
};

export const PROGRESS_DOC: ComponentDoc = {
  purpose: "dsDocProgressPurpose",
  usage: "dsDocProgressUsage",
  accessibility: "dsDocProgressA11y",
  preview: (
    <Preview className="block">
      <Progress value={64} aria-label="64%" className="max-w-sm" />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <div className="w-full space-y-3">
        <MatrixRow label="value, max">
          <Progress value={3} max={5} aria-label="3 of 5" className="max-w-sm" />
        </MatrixRow>
        <MatrixRow label="indeterminate">
          <Progress aria-label="Loading" className="max-w-sm" />
        </MatrixRow>
      </div>
    </Preview>
  ),
  props: [
    { name: "value", type: "number", description: "dsPropProgressValue" },
    { name: "max", type: "number", default: "100", description: "dsPropProgressMax" },
    { name: "aria-label", type: "string", description: "dsPropProgressLabel" },
  ],
  related: ["spinner", "skeleton"],
};

export const STALE_DATA_DOC: ComponentDoc = {
  purpose: "dsDocStaleDataPurpose",
  usage: "dsDocStaleDataUsage",
  accessibility: "dsDocStaleDataA11y",
  preview: (
    <Preview>
      <StaleDataNotice inline error={null} onRetry={() => {}} />
    </Preview>
  ),
  props: [
    requiredProp("error", "unknown", "dsPropRetryError"),
    requiredProp("onRetry", "() => void", "dsPropStaleDataRetry"),
  ],
  guidelines: [textGuideline("dsDocStaleDataDo1", "dsDocStaleDataDont1")],
  related: ["alert", "skeleton"],
};

export const CONNECTION_DOC: ComponentDoc = {
  purpose: "dsDocConnectionPurpose",
  usage: "dsDocConnectionUsage",
  accessibility: "dsDocConnectionA11y",
  preview: (
    <Preview>
      <ConnectionIndicator connected />
      <ConnectionIndicator connected={false} />
    </Preview>
  ),
  props: [requiredProp("connected", "boolean", "dsPropConnectionConnected")],
  related: ["status-dot"],
};
