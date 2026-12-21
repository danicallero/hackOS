"use client";

import { useState } from "react";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import type { PublicSponsor } from "@/components/public/public-types";
import { cn } from "@/lib/utils";

const SQUARE_ASPECT_TOLERANCE = 0.12;

function isSquareMark(width: number, height: number) {
  return Math.abs(width / height - 1) <= SQUARE_ASPECT_TOLERANCE;
}

/**
 * A logo that fails to load (dead URL, no venue uplink) shows the sponsor's name, not a
 * broken-image icon.
 */
export function SponsorMark({
  sponsor,
  className,
}: {
  sponsor: PublicSponsor;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [isSquare, setIsSquare] = useState(false);

  if (!sponsor.logoUrl || failed) {
    return (
      <span className="text-center text-[1.1em] font-semibold wrap-break-word hyphens-auto">
        {sponsor.name}
      </span>
    );
  }
  return (
    <SponsorLogo
      logoUrl={sponsor.logoUrl}
      logoNegativeUrl={sponsor.logoNegativeUrl}
      alt={sponsor.name}
      className={cn(className, isSquare && "scale-75")}
      inset={false}
      onError={() => setFailed(true)}
      onLoad={(event) => {
        const { naturalHeight, naturalWidth } = event.currentTarget;
        setIsSquare(isSquareMark(naturalWidth, naturalHeight));
      }}
    />
  );
}
