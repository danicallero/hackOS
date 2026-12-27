import { cn } from "@/lib/utils";

export function TvMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      style={{ height: "3.6em", width: "3.6em" }}
      aria-hidden="true"
    >
      <g className="tv-mark-head">
        <g className="tv-mark-antenna-left">
          <path d="M26 19C25 11 21 6 14 5" />
          <circle cx="13" cy="5" r="2.6" fill="currentColor" stroke="none" />
        </g>
        <g className="tv-mark-antenna-right">
          <path d="M38 19C39 11 43 6 50 5" />
          <circle cx="51" cy="5" r="2.6" fill="currentColor" stroke="none" />
        </g>
        <path d="M8 23Q8 19 13 19H51Q56 19 56 23L53.5 46Q53 50 49 50H15Q11 50 10.5 46Z" />
        <path
          d="M15 27h12M21 27v13M30 27l5 13 5-13"
          strokeWidth="3.2"
          transform="translate(4.5 1)"
        />
      </g>
      <path d="M24 50v8h-6" />
      <path className="tv-mark-foot" d="M40 50v8h6" />
    </svg>
  );
}
