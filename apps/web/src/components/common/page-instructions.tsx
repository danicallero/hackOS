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
import { deadlineText } from "@/lib/company-pending";
import { type I18nText, useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import type { SponsorPageKey } from "./sponsor-page-settings";

const LONG_INSTRUCTIONS = 280;

/**
 * H71: the organisation's instructions for a planning page and its deadline
 * (H73); nothing when neither is set. One collapsible line that remembers each
 * account's choice.
 */
export function PageInstructions({
  page,
  body,
  dueDate = null,
}: {
  page: SponsorPageKey;
  body: I18nText;
  dueDate?: string | null;
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const content = textForDisplay(body, language);
  // Long instructions would push the page's work area below the fold, so they
  // start folded until the account chooses otherwise.
  const [open, setOpen] = usePersistedState(
    `sponsor-instructions:${me?.id ?? 0}:${page}`,
    content.length <= LONG_INSTRUCTIONS,
    { storage: "local" },
  );
  const deadline = deadlineText(dueDate, t, language);
  if (!content) return deadline ? <p className="type-label py-1">{deadline}</p> : null;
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
          {deadline && <span className="font-normal text-muted-foreground">{deadline}</span>}
        </AccordionTrigger>
        <AccordionContent className="space-y-2 pt-1 pb-0">
          <Markdown className="max-h-[40vh] max-w-prose overflow-y-auto">{content}</Markdown>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
