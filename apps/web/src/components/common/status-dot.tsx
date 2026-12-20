import { TONE_DOT, TONE_ICON, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * Quiet state marker: a tone marker beside its label, no pill. The marker is a
 * dot, or `icon` when a glyph names the state better. The neutral tone carries
 * no dot (docs/ui-standard.md §3): a grey dot on every resting state says
 * nothing, so the label alone is muted instead.
 */
export function StatusDot({
  tone,
  children,
  className,
  icon,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
  /** Replaces the dot; takes the tone's color unless it sets its own. */
  icon?: React.ReactNode;
}) {
  const quiet = tone === "neutral" && !icon;
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-1.5 text-sm whitespace-nowrap",
        quiet ? "text-muted-foreground" : "text-foreground",
        className,
      )}
    >
      {icon ? (
        <span className={cn("inline-flex shrink-0 [&>svg]:size-3.5", TONE_ICON[tone])}>{icon}</span>
      ) : quiet ? null : (
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[tone])} />
      )}
      <span className="self-baseline">{children}</span>
    </span>
  );
}
