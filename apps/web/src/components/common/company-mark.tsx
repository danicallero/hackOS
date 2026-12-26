import { SponsorLogo } from "@/components/common/sponsor-logo";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/** H44 */
export function CompanyMark({
  name,
  logoUrl,
  logoNegativeUrl,
  compact = false,
  size = "default",
  className,
}: {
  name: string;
  logoUrl: string | null | undefined;
  logoNegativeUrl?: string | null;
  compact?: boolean;
  /** Both for a `PageHeader`: `large` on the company's own record, `header` on a record it signs. */
  size?: "default" | "header" | "large";
  className?: string;
}) {
  const initialsMark = (
    <span
      className={cn(
        "font-medium text-muted-foreground",
        size === "large" ? "text-2xl" : size === "header" ? "text-base" : "text-xs",
      )}
    >
      {initials(name)}
    </span>
  );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-surface bg-print p-1 dark:bg-card",
        size === "large" && "size-20 p-2 sm:size-24",
        size === "header" && "size-header-mark",
        size === "default" && (compact ? "size-7" : "size-10"),
        className,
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
