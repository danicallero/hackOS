import { SponsorLogo } from "@/components/common/sponsor-logo";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** A company's row or record logo, with initials when none exists (H44). */
export function CompanyMark({
  name,
  logoUrl,
  logoNegativeUrl,
  compact = false,
  size = "default",
}: {
  name: string;
  logoUrl: string | null | undefined;
  logoNegativeUrl?: string | null;
  compact?: boolean;
  size?: "default" | "large";
}) {
  const initialsMark = (
    <span
      className={cn("font-medium text-muted-foreground", size === "large" ? "text-2xl" : "text-xs")}
    >
      {initials(name)}
    </span>
  );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-surface bg-print p-1 dark:bg-card",
        size === "large" ? "size-20 p-2 sm:size-24" : compact ? "size-7" : "size-10",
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
