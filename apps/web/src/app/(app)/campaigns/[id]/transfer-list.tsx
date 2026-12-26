"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Progress } from "@/components/ui/progress";
import { surfaceVariants } from "@/components/ui/surface";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Transfer, Transfers } from "./use-transfers";

export function TransferList({
  queues,
}: {
  queues: readonly { transfers: Transfers; failed: string }[];
}) {
  const { t } = useLocale();
  if (queues.every(({ transfers }) => transfers.transfers.length === 0)) return null;
  return (
    <ul
      aria-label={t("campaignFileTransfers")}
      className={cn(
        surfaceVariants({ padding: "none" }),
        "max-h-52 divide-y divide-border overflow-y-auto",
      )}
    >
      {queues.flatMap(({ transfers, failed }) =>
        transfers.transfers.map((transfer) => (
          <TransferRow
            key={transfer.id}
            transfer={transfer}
            failed={failed}
            onRetry={() => transfers.retry(transfer.id)}
            onRemove={() => transfers.remove(transfer.id)}
          />
        )),
      )}
    </ul>
  );
}

function TransferRow({
  transfer: { name, status, percent, error, blamed },
  failed,
  onRetry,
  onRemove,
}: {
  transfer: Transfer;
  failed: string;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const hasFailed = status === "failed";
  return (
    <li className="flex min-h-12 items-center gap-3 px-3 py-2">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
          <span className="truncate" title={name}>
            {name}
          </span>
          {!hasFailed && (
            <span className="shrink-0 tabular-nums type-meta">
              {status === "waiting" ? t("campaignFileWaiting") : `${percent} %`}
            </span>
          )}
        </div>
        {hasFailed ? (
          <FieldError className="pb-0 wrap-anywhere">
            {apiErrorText(error, t, failed)}
            {blamed.length > 0 && ` ${blamed.join(", ")}`}
          </FieldError>
        ) : (
          <Progress value={percent} aria-label={name} />
        )}
      </div>
      {hasFailed && canRetry(error) && (
        <Button variant="outline" onClick={onRetry}>
          {t("retry")} <span className="sr-only">{name}</span>
        </Button>
      )}
      <IconButton
        variant="ghost"
        label={t(hasFailed ? "campaignFileDismiss" : "campaignFileCancel", { name })}
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </IconButton>
    </li>
  );
}
