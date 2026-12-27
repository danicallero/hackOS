"use client";

import { CAMPAIGN_DELIVERY_MAX_ITEMS, type CampaignAsset } from "@hackos/shared/campaigns";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { surfaceVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CampaignImage } from "../../campaign-image";
import { ImagePicker, type ImageUse } from "../../image-picker";

const EMAIL_TYPES = ["image/png", "image/jpeg"];
const EMAIL_IMAGES: ImageUse = {
  accept: EMAIL_TYPES.join(","),
  hint: "campaignEmailImageHint",
  allows: ({ mimeType }) => EMAIL_TYPES.includes(mimeType),
};

/** First which image, then what it says to whoever does not see it: the email drops one without. */
export function EmailImageInsert({
  id,
  campaignId,
  attached,
  onInsert,
  onClose,
}: {
  id: string;
  campaignId: number;
  attached: readonly CampaignAsset[];
  onInsert: (file: CampaignAsset, alt: string) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [chosen, setChosen] = useState<CampaignAsset | null>(null);
  const [alt, setAlt] = useState("");
  const [missing, setMissing] = useState(false);
  const isFull =
    chosen !== null &&
    attached.length >= CAMPAIGN_DELIVERY_MAX_ITEMS &&
    !attached.some((file) => file.id === chosen.id);

  function insert() {
    if (!chosen || isFull) return;
    const text = alt.replace(/\s+/g, " ").trim();
    if (text === "") {
      setMissing(true);
      document.getElementById(id)?.focus();
      return;
    }
    onInsert(chosen, text);
  }

  function chooseAnother() {
    setChosen(null);
    setAlt("");
    setMissing(false);
  }

  if (!chosen) {
    return <ImagePicker campaignId={campaignId} use={EMAIL_IMAGES} onChoose={setChosen} />;
  }
  return (
    <div className={cn(surfaceVariants({ padding: "compact" }), "flex items-start gap-3")}>
      <CampaignImage
        campaignId={campaignId}
        assetId={chosen.id}
        alt=""
        className="size-24 shrink-0"
      />
      <div className="grid min-w-0 flex-1 gap-2">
        <Label htmlFor={id} required>
          {t("campaignEmailImageAlt")}
        </Label>
        <Input
          id={id}
          autoFocus
          autoComplete="off"
          aria-required
          aria-invalid={missing || undefined}
          aria-describedby={`${id}-note`}
          value={alt}
          onChange={(event) => {
            setAlt(event.target.value);
            setMissing(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            // It is inside the form of the whole email.
            event.preventDefault();
            insert();
          }}
        />
        <div id={`${id}-note`} className="type-meta">
          {missing ? (
            <FieldError className="pb-0">{t("fieldRequired")}</FieldError>
          ) : (
            t("campaignEmailImageAltHint")
          )}
        </div>
        {isFull && (
          <FieldError className="pb-0">
            {t("campaignEmailImagesFull", { max: CAMPAIGN_DELIVERY_MAX_ITEMS })}
          </FieldError>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={isFull} onClick={insert}>
            {t("campaignEmailInsert")}
          </Button>
          <Button type="button" variant="ghost" onClick={chooseAnother}>
            {t("campaignEmailOtherImage")}
          </Button>
        </div>
      </div>
    </div>
  );
}
