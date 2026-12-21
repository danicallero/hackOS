"use client";

import Link from "next/link";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { Button } from "@/components/ui/button";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { PublicSponsor } from "./public-types";

/**
 * H45: enterprise priority is ascending (1 is primary), shared by both event
 * surfaces. A logo opens the company page for signed-in viewers (H44; the page
 * needs a session) and the company's website otherwise.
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
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6", className)}>
      {ordered.map((sponsor) => {
        const name = <span className="whitespace-normal font-medium">{sponsor.name}</span>;
        const mark = sponsor.logoUrl ? (
          <SponsorLogo
            logoUrl={sponsor.logoUrl}
            logoNegativeUrl={sponsor.logoNegativeUrl}
            alt={sponsor.name}
            className="max-h-10 max-w-[80%] object-contain"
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
              <Button
                asChild
                variant="ghost"
                className="h-24 w-full justify-center rounded-surface p-6"
              >
                <Link href={`/companies/${sponsor.enterpriseId}`} aria-label={sponsor.name}>
                  {mark}
                </Link>
              </Button>
            ) : sponsor.website ? (
              <Button
                asChild
                variant="ghost"
                className="h-24 w-full justify-center rounded-surface p-6"
              >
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
              <div className="flex h-24 items-center justify-center p-6">{mark}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
