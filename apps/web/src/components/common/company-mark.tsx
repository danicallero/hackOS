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
  const initialsMark = (
    <span className="text-xs font-medium text-muted-foreground">{initials(name)}</span>
  );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-surface bg-print p-1 dark:bg-card",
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
          fallback={initialsMark}
        />
      ) : (
        initialsMark
      )}
    </span>
  );
}
