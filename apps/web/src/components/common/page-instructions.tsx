"use client";

import { useRef, useState } from "react";
import { MultilingualInput } from "@/components/common/questionnaire-builder";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { type I18nText, useLocale } from "@/lib/i18n";

export function PageInstructions({
  body,
  title,
  saveError,
  canEdit,
  onSave,
}: {
  body: I18nText;
  title: string;
  saveError: string;
  canEdit: boolean;
  onSave: (body: I18nText) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(body);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function save() {
    setPending(true);
    setError(null);
    try {
      await onSave(draft);
      setEditing(false);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }
  const content = textForDisplay(body, language);
  const longContent = content.length > 500 || content.split("\n").length > 8;
  if (!canEdit && !content) return null;
  return (
    <Accordion type="single" collapsible value={open} onValueChange={setOpen}>
      <AccordionItem
        value="instructions"
        className="rounded-surface border bg-card px-4 last:border-b"
      >
        <AccordionTrigger ref={trigger}>{title}</AccordionTrigger>
        <AccordionContent className="space-y-4">
          {editing ? (
            <>
              <MultilingualInput label={title} textarea value={draft} onChange={setDraft} />
              {error ? (
                <p role="alert" className="text-destructive">
                  {apiErrorText(error, t, saveError)}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button type="button" onClick={save} loading={pending}>
                  {t("save")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    setDraft(body);
                    setError(null);
                    setEditing(false);
                  }}
                >
                  {t("cancel")}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="max-w-prose whitespace-pre-wrap text-pretty wrap-anywhere">{content}</p>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    setDraft(body);
                    setError(null);
                    setEditing(true);
                  }}
                >
                  {t("edit")}
                </Button>
              )}
            </>
          )}
          {longContent && !editing && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen("");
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
