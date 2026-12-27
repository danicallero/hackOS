"use client";

import type { CampaignRenderProblem } from "@hackos/shared/campaigns";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { RequiredMark } from "@/components/ui/label";
import { imageName, problemText } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";
import { CampaignImage } from "../../campaign-image";
import { ImagePicker, type ImageUse } from "../../image-picker";
import { type PieceInput, pieceInputId } from "./use-piece-draft";

/** The API refuses videos and rendered files as the images of a piece. */
const PIECE_IMAGES: ImageUse = {
  accept: "image/png,image/jpeg,image/webp",
  hint: "campaignUploadImageHint",
  allows: ({ origin }) => origin === "uploaded",
};

export function PieceImageField({
  campaignId,
  epoch,
  input,
  assetId,
  required,
  problem,
  readOnly,
  onChange,
}: {
  campaignId: number;
  /** Another value means that the piece starts from another version. */
  epoch: number;
  input: PieceInput;
  assetId: number | undefined;
  required: boolean;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  onChange: (assetId: number | null) => void;
}) {
  const { t } = useLocale();
  const id = pieceInputId(input);
  const [open, setOpen] = useState(false);
  const label = imageName(input.name, t);
  const control = useRef<HTMLButtonElement>(null);

  function choose(chosen: number | null) {
    onChange(chosen);
    setOpen(false);
    // The tile or the button that was pressed is gone.
    control.current?.focus();
  }

  return (
    <fieldset
      className="grid min-w-0 gap-2 sm:col-span-2"
      aria-describedby={problem ? `${id}-error` : undefined}
      disabled={readOnly}
    >
      <legend className="type-label mb-2">
        {label}
        {required && <RequiredMark />}
      </legend>
      <div className="flex items-center gap-3">
        {assetId !== undefined && (
          <CampaignImage
            campaignId={campaignId}
            assetId={assetId}
            alt={label}
            className="size-24 shrink-0"
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            ref={control}
            id={id}
            type="button"
            variant="outline"
            aria-expanded={open}
            aria-controls={open ? `${id}-picker` : undefined}
            onClick={() => setOpen(!open)}
          >
            {t(assetId === undefined ? "campaignChooseImage" : "campaignChangeImage")}
          </Button>
          {assetId !== undefined && (
            <Button type="button" variant="ghost" onClick={() => choose(null)}>
              {t("remove")}
            </Button>
          )}
        </div>
      </div>
      {problem && (
        <FieldError id={`${id}-error`} className="pb-0">
          {problemText(problem, t)}
        </FieldError>
      )}
      {open && (
        <div id={`${id}-picker`}>
          <ImagePicker
            key={epoch}
            campaignId={campaignId}
            use={PIECE_IMAGES}
            chosen={assetId}
            onChoose={({ id: chosen }) => choose(chosen)}
          />
        </div>
      )}
    </fieldset>
  );
}
