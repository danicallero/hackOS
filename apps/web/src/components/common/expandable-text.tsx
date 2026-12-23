"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const CLAMP = {
  3: { limit: 240, className: "line-clamp-3" },
  4: { limit: 280, className: "line-clamp-4" },
} as const;

/** Text over the limit starts cut at `lines`. */
export function ExpandableText({ text, lines = 3 }: { text: string; lines?: keyof typeof CLAMP }) {
  const { t } = useLocale();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const clamp = CLAMP[lines];
  const long = text.length > clamp.limit;
  return (
    <div className="space-y-1">
      <p
        id={id}
        className={cn(
          "max-w-prose wrap-anywhere text-pretty",
          expanded || !long ? "whitespace-pre-line" : clamp.className,
        )}
      >
        {text}
      </p>
      {long && (
        <Button
          type="button"
          variant="link"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
        >
          {t(expanded ? "showLess" : "showMore")}
        </Button>
      )}
    </div>
  );
}
