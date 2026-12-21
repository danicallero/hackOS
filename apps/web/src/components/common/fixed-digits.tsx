import { cn } from "@/lib/utils";

/**
 * Digits in fixed-width cells. Arvo has no tabular figures, so a ticking
 * number would change width every second and drag its neighbours with it.
 */
export function FixedDigits({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      <span className="sr-only">{text}</span>
      {Array.from(text).map((char, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: positional cells; a digit keeps its slot.
          key={index}
          aria-hidden="true"
          className={cn("inline-block text-center", /\d/.test(char) ? "w-[0.64em]" : "w-[0.32em]")}
        >
          {char}
        </span>
      ))}
    </span>
  );
}
