import { SponsorLogo } from "@/components/common/sponsor-logo";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** A company's logo at the size of a row's picture; initials without one (H44). */
export function CompanyMark({
  name,
  logoUrl,
  logoNegativeUrl,
  compact = false,
}: {
  name: string;
  logoUrl: string | null | undefined;
  logoNegativeUrl?: string | null;
  compact?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1 dark:bg-card",
        compact ? "size-7" : "size-10",
      )}
    >
      {logoUrl ? (
        <SponsorLogo
          logoUrl={logoUrl}
          logoNegativeUrl={logoNegativeUrl}
          alt=""
          className="max-h-full max-w-full object-contain"
          inset={false}
        />
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{initials(name)}</span>
      )}
    </span>
  );
}

/** The large logo tile a company's hero leads with (H44). */
export function CompanyLogoTile({
  name,
  logoUrl,
  logoNegativeUrl,
  className,
}: {
  name: string;
  logoUrl: string | null | undefined;
  logoNegativeUrl?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex size-28 shrink-0 items-center justify-center rounded-surface bg-white p-4 shadow-md sm:size-36 dark:bg-card",
        className,
      )}
    >
      {logoUrl ? (
        <SponsorLogo
          logoUrl={logoUrl}
          logoNegativeUrl={logoNegativeUrl}
          alt=""
          className="max-h-full max-w-full object-contain"
        />
      ) : (
        <span aria-hidden="true" className="text-4xl font-medium text-muted-foreground">
          {initials(name)}
        </span>
      )}
    </div>
  );
}
