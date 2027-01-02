"use client";

import { SponsorLogo } from "@/components/common/sponsor-logo";
import { LinkButton } from "@/components/ui/link-button";
import { surfaceVariants } from "@/components/ui/surface";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { PublicSponsor } from "./public-types";

/**
 * H45: enterprise priority is ascending (1 is primary). The company page
 * needs a session, so signed-out viewers get the company's website (H44).
 */
export function SponsorGrid({
  sponsors,
  boxed = false,
  className,
}: {
  sponsors: PublicSponsor[];
  /** Draws each tile's edge, so it shares a top with the cards beside it. */
  boxed?: boolean;
  className?: string;
}) {
  const { status } = useSessionContext();
  const signedIn = status === "authenticated";
  const ordered = [...sponsors].sort(
    (a, b) => (a.priority ?? 9999) - (b.priority ?? 9999) || a.name.localeCompare(b.name),
  );
  const tile = cn(
    "justify-center text-center",
    boxed ? "h-40 p-(--inset-overlay)" : "h-36 px-3 py-5",
  );
  return (
    <ul className={cn("grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4", className)}>
      {ordered.map((sponsor) => {
        const name = <span className="whitespace-normal font-medium">{sponsor.name}</span>;
        const mark = sponsor.logoUrl ? (
          <SponsorLogo
            logoUrl={sponsor.logoUrl}
            logoNegativeUrl={sponsor.logoNegativeUrl}
            alt={sponsor.name}
            className="size-full object-contain"
            fallback={name}
          />
        ) : (
          name
        );
        return (
          <li
            key={sponsor.enterpriseId}
            className={cn(boxed && surfaceVariants({ padding: "none" }))}
          >
            {signedIn ? (
              <LinkButton
                variant="ghost"
                className={cn("w-full rounded-surface", tile)}
                href={`/companies/${sponsor.enterpriseId}`}
                aria-label={sponsor.name}
              >
                {mark}
              </LinkButton>
            ) : sponsor.website ? (
              <LinkButton
                variant="ghost"
                className={cn("w-full rounded-surface", tile)}
                href={sponsor.website}
                newTab
                aria-label={sponsor.name}
              >
                {mark}
              </LinkButton>
            ) : (
              <div className={cn("flex items-center", tile)}>{mark}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
