"use client";

import { Markdown } from "@/components/common/markdown";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { textForDisplay } from "@/lib/challenges";
import { type I18nText, useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import type { SponsorPageKey } from "./sponsor-page-settings";

/**
 * H71: the organisation's instructions for a planning page; nothing when
 * unwritten. One collapsible line that remembers each account's choice.
 */
export function PageInstructions({ page, body }: { page: SponsorPageKey; body: I18nText }) {
  const { t, language } = useLocale();
  const me = useMe();
  const [open, setOpen] = usePersistedState(`sponsor-instructions:${me?.id ?? 0}:${page}`, true, {
    storage: "local",
  });
  const content = textForDisplay(body, language);
  if (!content) return null;
  return (
    <Accordion
      type="single"
      collapsible
      value={open ? "instructions" : ""}
      onValueChange={(value) => setOpen(value !== "")}
    >
      <AccordionItem value="instructions" className="border-b-0 last:border-b-0">
        <AccordionTrigger className="flex-none justify-start gap-2 py-1">
          {t("sponsorPageInstructions")}
        </AccordionTrigger>
        <AccordionContent className="space-y-2 pt-1 pb-0">
          <Markdown className="max-w-prose">{content}</Markdown>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
