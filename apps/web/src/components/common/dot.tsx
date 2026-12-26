import { TONE_DOT, type Tone } from "@/lib/tones";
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
