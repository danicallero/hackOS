"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { type MessageKey, useLocale } from "@/lib/i18n";

export interface ExplainerItem {
  question: MessageKey;
  answer: MessageKey;
}

/** Short questions that open on demand, so a step explains itself without a wall of text. */
export function Explainer({ items }: { items: readonly ExplainerItem[] }) {
  const { t } = useLocale();
  return (
    <Accordion type="single" collapsible className="border-y">
      {items.map(({ question, answer }) => (
        <AccordionItem key={question} value={question}>
          <AccordionTrigger className="py-3">{t(question)}</AccordionTrigger>
          <AccordionContent className="text-muted-foreground max-w-prose text-pretty">
            {t(answer)}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
