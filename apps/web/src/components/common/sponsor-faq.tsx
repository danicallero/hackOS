"use client";

import { EmptyState } from "@/components/common/empty-state";

import { Markdown } from "@/components/common/markdown";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { textForDisplay } from "@/lib/challenges";
import { type I18nText, useLocale } from "@/lib/i18n";

export interface FaqItem {
  kind: "qa" | "text";
  heading: I18nText;
  body: I18nText;
}

export interface SponsorFaqResponse {
  items: FaqItem[];
}

/** H58: the organisation's answers for sponsors, questions collapsed. */
export function FaqItemsDisplay({ items }: { items: FaqItem[] }) {
  const { t, language } = useLocale();
  if (items.length === 0) {
    return <EmptyState art="list" inline title={t("noSponsorFaqYet")} />;
  }
  return (
    <div className="space-y-(--page-section-gap)">
      {items.map((item, index) =>
        item.kind === "text" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static content has no stable id.
          <div key={index} className="space-y-1">
            <h3 className="type-subheading">{textForDisplay(item.heading, language)}</h3>
            <Markdown className="text-muted-foreground text-sm">
              {textForDisplay(item.body, language)}
            </Markdown>
          </div>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static content has no stable id.
          <Accordion key={index} type="multiple">
            <AccordionItem value={String(index)}>
              <AccordionTrigger>{textForDisplay(item.heading, language)}</AccordionTrigger>
              <AccordionContent>
                <Markdown>{textForDisplay(item.body, language)}</Markdown>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        ),
      )}
    </div>
  );
}
