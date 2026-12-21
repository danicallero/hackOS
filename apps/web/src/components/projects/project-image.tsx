"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { useState } from "react";
import { Modal } from "@/components/common/modal";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/** Thumbnail that opens the full image in a lightbox instead of a new tab. */
export function ProjectImage({
  thumbnailSrc,
  src,
  alt,
}: {
  thumbnailSrc: string;
  src: string;
  alt: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PlainButton
        type="button"
        onClick={() => setOpen(true)}
        aria-label={alt}
        className="cursor-zoom-in overflow-hidden rounded-frame border border-border/60 bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        {/* biome-ignore lint/performance/noImgElement: policy-checked project images bypass shared optimizer caches. */}
        <img
          src={thumbnailSrc}
          alt={alt}
          className="aspect-video w-full object-contain"
          loading="lazy"
        />
      </PlainButton>
      <Modal open={open} onOpenChange={setOpen} title={alt}>
        <div className="flex flex-col items-center gap-3">
          {/* biome-ignore lint/performance/noImgElement: policy-checked project images bypass shared optimizer caches. */}
          <img src={src} alt={alt} className="max-h-[80dvh] min-h-0 w-full object-contain" />
          <Button asChild variant="outline">
            <a href={src} target="_blank" rel="noreferrer">
              <ArrowSquareOutIcon aria-hidden="true" className="size-4" />
              {t("openInNewTab")}
            </a>
          </Button>
        </div>
      </Modal>
    </>
  );
}
