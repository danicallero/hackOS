"use client";

import type { BrandFile, BrandSlot } from "@hackos/shared/brand";
import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { surfaceVariants } from "@/components/ui/surface";
import { HoverHint } from "@/components/ui/tooltip";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { brandFilesApi, brandFileUrl } from "@/lib/brand-files";
import { brandSlotName } from "@/lib/brand-slot-name";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const brandSlotButtonId = (slot: BrandSlot) => `brand-slot-${slot.key}`;

/** Drawn in a light color, to go over a dark one. */
const isLight = ({ fileName }: BrandSlot) => fileName.endsWith("-cream");

/** The picture is the button in both states, so uploading does not take the focus away with it. */
export function BrandSlotTile({
  slot,
  file,
  onPick,
  onDelete,
}: {
  slot: BrandSlot;
  file: BrandFile | null;
  onPick: () => void;
  onDelete: () => void;
}) {
  const { t } = useLocale();
  const name = brandSlotName(slot, t);
  const [failure, setFailure] = useState<{ sha256: string; error: unknown } | null>(null);
  const failed = file !== null && failure?.sha256 === file.sha256 ? failure : null;
  const { width, height } = file ?? slot;

  const actions: RowAction[] = [
    ...(failed && canRetry(failed.error)
      ? [
          {
            id: "retry",
            label: t("retry"),
            icon: <ArrowClockwiseIcon aria-hidden="true" />,
            onSelect: () => setFailure(null),
          },
        ]
      : []),
    {
      id: "replace",
      label: t("brandReplace"),
      icon: <UploadSimpleIcon aria-hidden="true" />,
      onSelect: onPick,
    },
    {
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      destructive: true,
      onSelect: onDelete,
    },
  ];

  return (
    <li className="min-w-0 space-y-2">
      <PlainButton
        id={brandSlotButtonId(slot)}
        aria-label={t(file ? "brandReplaceNamed" : "brandUploadNamed", { name })}
        onClick={onPick}
        className={cn(
          surfaceVariants({ padding: "none" }),
          "grid aspect-4/3 w-full place-items-center overflow-hidden p-3",
          // The art keeps its colors in both themes, so what is behind it does too.
          file && !failed
            ? ["bg-muted", isLight(slot) ? "dark" : "light"]
            : "border-dashed bg-transparent text-muted-foreground hover:bg-row-hover",
        )}
      >
        {!file && <UploadSimpleIcon aria-hidden="true" className="size-5" />}
        {failed && (
          <span className="text-center text-pretty type-meta">
            {apiErrorText(failed.error, t, t("couldNotLoadBrandFile"))}
          </span>
        )}
        {file && !failed && (
          // biome-ignore lint/performance/noImgElement: private and served by the API, which next/image cannot read.
          <img
            src={brandFileUrl(file)}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full min-h-0 object-contain"
            onError={() =>
              void brandFilesApi
                .previewError(slot.key)
                .then((error) => setFailure({ sha256: file.sha256, error }))
            }
          />
        )}
      </PlainButton>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1 type-meta">
          <p className="type-row-title text-pretty text-foreground">{name}</p>
          <HoverHint text={slot.fileName} whenCut>
            <p className="truncate">{slot.fileName}</p>
          </HoverHint>
          <p className="tabular-nums">
            {Math.round(width)} × {Math.round(height)}
          </p>
        </div>
        {file && (
          <RowActions menuOnly menuLabel={t("rowActionsAria", { name })} actions={actions} />
        )}
      </div>
    </li>
  );
}
