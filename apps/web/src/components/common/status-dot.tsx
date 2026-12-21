import { TONE_DOT, TONE_ICON, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** Labelled when given an `aria-label`. */
export function Dot({
  tone = "brand",
  className,
  ...props
}: { tone?: Tone } & React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden={props["aria-label"] ? undefined : true}
      className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[tone], className)}
      {...props}
    />
  );
}

/**
 * docs/ui-standard.md §3: the neutral tone carries no dot, since a grey dot on every resting state
 * says nothing.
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
  /** Takes the tone's color unless it sets its own. */
  icon?: React.ReactNode;
}) {
  const quiet = tone === "neutral" && !icon;
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-(--space-related) text-sm whitespace-nowrap",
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
