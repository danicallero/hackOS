"use client";

import { TransferList } from "@/components/common/transfer-list";
import { UploadButton } from "@/components/common/upload-button";
import { type Transfer, useTransfers } from "@/hooks/use-transfers";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";

const STEPS = 20;

/** Stands in for an upload: it only waits, and nothing leaves the browser. */
async function pretend(signal: AbortSignal, onProgress: (done: number) => void) {
  for (let step = 1; step <= STEPS; step += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    signal.throwIfAborted();
    onProgress(step);
  }
}

function UploadDemo() {
  const { t } = useLocale();
  const transfers = useTransfers();
  return (
    <div className="w-full max-w-md space-y-3">
      <UploadButton
        accept="image/*"
        onFiles={(files) =>
          transfers.start(files.map(({ name }) => ({ name, size: STEPS, run: pretend })))
        }
      />
      <TransferList queues={[{ transfers, failed: t("uploadFailed") }]} />
    </div>
  );
}

function Still({ state }: { state: Pick<Transfer, "status" | "percent"> }) {
  const { t } = useLocale();
  const transfer = { id: "sample", name: "emilia.png", error: new Error(), blamed: [], ...state };
  const transfers = {
    transfers: [transfer],
    busy: false,
    start: () => {},
    retry: () => {},
    remove: () => {},
  };
  return (
    <div className="w-full max-w-md">
      <TransferList queues={[{ transfers, failed: t("uploadFailed") }]} />
    </div>
  );
}

export const UPLOAD_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocUploadButtonPurpose",
  usage: "dsDocUploadButtonUsage",
  accessibility: "dsDocUploadButtonA11y",
  preview: (
    <Preview>
      <UploadDemo />
    </Preview>
  ),
  props: [
    requiredProp("accept", "string", "dsPropUploadButtonAccept"),
    requiredProp("onFiles", "(files: readonly File[]) => void", "dsPropUploadButtonOnFiles"),
    prop("variant", '"outline"', "dsPropUploadButtonVariant"),
  ],
  related: ["transfer-list", "file-upload-field"],
};

export const TRANSFER_LIST_DOC: ComponentDoc = {
  purpose: "dsDocTransferListPurpose",
  usage: "dsDocTransferListUsage",
  accessibility: "dsDocTransferListA11y",
  preview: (
    <Preview>
      <UploadDemo />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-3">
      <MatrixRow label="waiting">
        <Still state={{ status: "waiting", percent: 0 }} />
      </MatrixRow>
      <MatrixRow label="active">
        <Still state={{ status: "active", percent: 40 }} />
      </MatrixRow>
      <MatrixRow label="failed">
        <Still state={{ status: "failed", percent: 40 }} />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp(
      "queues",
      "readonly { transfers: Transfers; failed: string }[]",
      "dsPropTransferListQueues",
    ),
  ],
  related: ["upload-button", "progress"],
};
