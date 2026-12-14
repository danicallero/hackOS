"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { useRef, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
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
 * unwritten. One collapsible line that remembers each account's choice, or an
 * icon button for hosts that place it in a toolbar.
 */
export function PageInstructions({
  page,
  body,
  variant = "line",
}: {
  page: "challenges" | "merch";
  body: I18nText;
  variant?: "line" | "button";
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const [open, setOpen] = usePersistedState(`sponsor-instructions:${me?.id ?? 0}:${page}`, true, {
    storage: "local",
  });
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = textForDisplay(body, language);
  const longContent = content.length > 500 || content.split("\n").length > 8;
  if (!content) return null;
  const title = t("sponsorPageInstructions");
  const text = (
    <p className="max-w-prose whitespace-pre-wrap text-pretty wrap-anywhere">{content}</p>
  );
  if (variant === "button")
    return (
      <>
        <IconButton label={title} variant="outline" onClick={() => setShown(true)}>
          <InfoIcon aria-hidden="true" />
        </IconButton>
        <Modal open={shown} onOpenChange={setShown} title={title}>
          {text}
        </Modal>
      </>
    );
  return (
    <Accordion
      type="single"
      collapsible
      value={open ? "instructions" : ""}
      onValueChange={(value) => setOpen(value !== "")}
    >
      <AccordionItem value="instructions" className="border-b-0 last:border-b-0">
        <AccordionTrigger ref={trigger} className="py-1">
          {title}
        </AccordionTrigger>
        <AccordionContent className="space-y-2 pt-1 pb-0">
          {text}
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
