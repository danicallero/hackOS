"use client";

import { useState } from "react";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import type { PublicSponsor } from "@/components/public/public-types";
import { type LogoBorder, useLogoBorder } from "@/lib/company";
import { cn } from "@/lib/utils";
import { TV_TONE } from "./tv-blocks";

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

/**
 * White silhouette on ink. Artwork with its own background would turn into a solid white box, so
 * it keeps its colours on a cream plate, as does a logo whose pixels cannot be read.
 */
export function inkLogo(
  sponsor: Pick<PublicSponsor, "logoUrl" | "logoNegativeUrl">,
  borders: { logo?: LogoBorder; negative?: LogoBorder },
): { url: string; silhouette: boolean } | null {
  const { logoUrl, logoNegativeUrl } = sponsor;
  if (logoNegativeUrl && borders.negative === undefined) return null;
  if (logoNegativeUrl && borders.negative === "clear")
    return { url: logoNegativeUrl, silhouette: true };
  if (!logoUrl || borders.logo === undefined) return null;
  return { url: logoUrl, silhouette: borders.logo === "clear" };
}

export function SponsorInkMark({ sponsor }: { sponsor: PublicSponsor }) {
  const logo = useLogoBorder(sponsor.logoUrl);
  const negative = useLogoBorder(sponsor.logoNegativeUrl);
  const art = inkLogo(sponsor, { logo, negative });
  if (!art && sponsor.logoUrl) return null;
  return (
    <span
      className={cn(
        "flex size-full items-center justify-center",
        art && !art.silhouette && [TV_TONE.cream, "p-[0.3em]"],
      )}
    >
      <SponsorMark
        sponsor={{ ...sponsor, logoUrl: art?.url ?? null, logoNegativeUrl: null }}
        className={cn(
          "max-h-full max-w-full object-contain",
          art?.silhouette && "brightness-0 invert",
        )}
      />
    </span>
  );
}
