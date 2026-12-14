"use client";

import { useRef } from "react";
import { Markdown } from "@/components/common/markdown";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { textForDisplay } from "@/lib/challenges";
import { type I18nText, useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";

/**
 * H71: the organisation's instructions for a planning page; nothing when
 * unwritten. One collapsible line that remembers each account's choice.
 */
export function PageInstructions({ page, body }: { page: "challenges" | "merch"; body: I18nText }) {
  const { t, language } = useLocale();
  const me = useMe();
  const [open, setOpen] = usePersistedState(`sponsor-instructions:${me?.id ?? 0}:${page}`, true, {
    storage: "local",
  });
  const trigger = useRef<HTMLButtonElement>(null);
  const content = textForDisplay(body, language);
  const longContent = content.length > 500 || content.split("\n").length > 8;
  if (!content) return null;
  return (
    <Accordion
      type="single"
      collapsible
      value={open ? "instructions" : ""}
      onValueChange={(value) => setOpen(value !== "")}
    >
      <AccordionItem value="instructions" className="border-b-0 last:border-b-0">
        <AccordionTrigger ref={trigger} className="py-1">
          {t("sponsorPageInstructions")}
        </AccordionTrigger>
        <AccordionContent className="space-y-2 pt-1 pb-0">
          <Markdown className="max-w-prose">{content}</Markdown>
          {longContent && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                requestAnimationFrame(() => trigger.current?.scrollIntoView({ block: "nearest" }));
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              {t("hideInstructions")}
            </Button>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
