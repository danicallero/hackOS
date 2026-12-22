"use client";

import { useState } from "react";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import type { PublicSponsor } from "@/components/public/public-types";
import { useInkLogo } from "@/lib/ink-logo";
import { cn } from "@/lib/utils";
import { TV_OUTLINE, TV_TONE } from "./tv-blocks";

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

/** One colour on ink; artwork that cannot be converted goes in greys on a cream plate. */
export function SponsorInkMark({ sponsor }: { sponsor: PublicSponsor }) {
  const ink = useInkLogo([sponsor.logoNegativeUrl, sponsor.logoUrl]);
  if (ink === undefined) return null;
  const plate = !ink && Boolean(sponsor.logoUrl);
  return (
    <span
      className={cn(
        "flex size-full items-center justify-center",
        plate && [TV_TONE.cream, "p-[0.3em]"],
      )}
    >
      <SponsorMark
        sponsor={{ ...sponsor, logoUrl: ink?.src ?? sponsor.logoUrl, logoNegativeUrl: null }}
        className={cn("max-h-full max-w-full object-contain", plate && "grayscale")}
      />
    </span>
  );
}

/** The plate is cream in both themes, so it takes the plain logo and turns to ink for a white one. */
export function SponsorPlate({ sponsor }: { sponsor: PublicSponsor }) {
  const light = useInkLogo([sponsor.logoUrl])?.light;
  return (
    <div
      className={cn(
        light ? TV_TONE.ink : TV_TONE.cream,
        TV_OUTLINE,
        "flex size-full items-center justify-center overflow-hidden p-[2em]",
      )}
    >
      <SponsorMark
        sponsor={{ ...sponsor, logoNegativeUrl: null }}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
}
