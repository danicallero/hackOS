import { cn } from "@/lib/utils";

/** Arvo has no tabular figures, so a ticking number would change width every second. */
export function FixedDigits({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      <span className="sr-only">{text}</span>
      {Array.from(text).map((char, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: positional cells; a digit keeps its slot.
          key={index}
          aria-hidden="true"
          className={cn(
            "inline-block text-center",
            /[\da-z]/i.test(char) ? "w-[0.64em]" : "w-[0.32em]",
          )}
        >
          {char}
        </span>
      ))}
    </span>
  );
}
