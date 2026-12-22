import { Dot } from "@/components/common/dot";
import { TONE_ICON, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * docs/ui-standard.md §3: the neutral tone carries no dot, since a grey dot on every resting state
 * says nothing.
 */
export function StatusBadge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone;
  /** Takes the tone's color unless it sets its own. */
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const quiet = tone === "neutral" && !icon;
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-(--space-related) text-sm whitespace-normal",
        quiet ? "text-muted-foreground" : "text-foreground",
        className,
      )}
    >
      {icon ? (
        <span className={cn("inline-flex shrink-0 [&>svg]:size-3.5", TONE_ICON[tone])}>{icon}</span>
      ) : quiet ? null : (
        <Dot tone={tone} />
      )}
      <span className="self-baseline">{children}</span>
    </span>
  );
}
