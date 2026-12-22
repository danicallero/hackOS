"use client";

import { ConnectionIndicator } from "@/components/common/live-bar";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { type ComponentDoc, MatrixRow, Preview, requiredProp, textGuideline } from "./doc-kit";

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
      <StaleDataNotice inline onRetry={() => {}} />
    </Preview>
  ),
  props: [requiredProp("onRetry", "() => void", "dsPropStaleDataRetry")],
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
  related: ["status-badge"],
};
