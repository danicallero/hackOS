"use client";

import Link from "next/link";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { Button } from "@/components/ui/button";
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
  // Without an edge to centre in, a mark starts at the section's text edge.
  const tile = boxed ? "h-40 justify-center p-6" : "h-36 justify-start px-3 py-5";
  return (
    <ul
      className={cn(
        "grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4",
        !boxed && "-mx-3",
        className,
      )}
    >
      {ordered.map((sponsor) => {
        const name = <span className="whitespace-normal font-medium">{sponsor.name}</span>;
        const mark = sponsor.logoUrl ? (
          <SponsorLogo
            logoUrl={sponsor.logoUrl}
            logoNegativeUrl={sponsor.logoNegativeUrl}
            alt={sponsor.name}
            className={cn("size-full object-contain", !boxed && "origin-left object-left")}
            fallback={name}
          />
        ) : (
          name
        );
        return (
          <li
            key={sponsor.enterpriseId}
            className={cn(boxed && "rounded-surface border border-border/60 bg-card")}
          >
            {signedIn ? (
              <Button asChild variant="ghost" className={cn("w-full rounded-surface", tile)}>
                <Link href={`/companies/${sponsor.enterpriseId}`} aria-label={sponsor.name}>
                  {mark}
                </Link>
              </Button>
            ) : sponsor.website ? (
              <Button asChild variant="ghost" className={cn("w-full rounded-surface", tile)}>
                <a
                  href={sponsor.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={sponsor.name}
                >
                  {mark}
                </a>
              </Button>
            ) : (
              <div className={cn("flex items-center", tile)}>{mark}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
