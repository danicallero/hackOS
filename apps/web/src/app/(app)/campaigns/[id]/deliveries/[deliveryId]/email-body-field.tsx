"use client";

import type { CampaignAsset, CampaignEmailContent } from "@hackos/shared/campaigns";
import type { Selection } from "@hackos/shared/markdown-edit";
import { ImageSquareIcon } from "@phosphor-icons/react/dist/csr/ImageSquare";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MarkdownField } from "@/components/common/markdown-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { insertEmailImage } from "@/lib/campaign-email-body";
import { useLocale } from "@/lib/i18n";
import { EmailImageInsert } from "./email-image-insert";

const TEXT_BOX = "min-h-64 max-h-[60vh]";

export function EmailBodyField({
  id,
  campaignId,
  content: { format, body },
  readOnly,
  invalid,
  files,
  onChange,
  onAttach,
}: {
  id: string;
  campaignId: number;
  content: CampaignEmailContent;
  readOnly: boolean;
  invalid: boolean;
  files: readonly CampaignAsset[];
  onChange: (body: string) => void;
  onAttach: (file: CampaignAsset) => void;
}) {
  const { t } = useLocale();
  const [inserting, setInserting] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cursor = useRef<Selection | null>(null);
  const images = useRef<HTMLDivElement>(null);
  const textBox = () => document.getElementById(id) as HTMLTextAreaElement | null;

  // A rewritten value moves the cursor to the end, so it is put back after it.
  useLayoutEffect(() => {
    const at = cursor.current;
    if (!at) return;
    cursor.current = null;
    textBox()?.focus();
    textBox()?.setSelectionRange(at.start, at.end);
  });

  // It opens under a tall text box, often below the edge of the screen.
  useEffect(() => {
    if (inserting) images.current?.scrollIntoView?.({ block: "center" });
  }, [inserting]);

  function insert(file: CampaignAsset, alt: string) {
    const box = textBox();
    const at = { start: box?.selectionStart ?? body.length, end: box?.selectionEnd ?? body.length };
    const edit = insertEmailImage(body, at, { format, assetId: file.id, alt });
    cursor.current = edit.selection;
    onAttach(file);
    onChange(edit.text);
    setInserting(false);
  }

  const label = t("campaignEmailBody");
  const describe = {
    readOnly,
    "aria-invalid": invalid || undefined,
    "aria-describedby": `${id}-note`,
  };
  const action = !readOnly && (
    <Button
      ref={trigger}
      type="button"
      variant="outline"
      aria-expanded={inserting}
      aria-controls={inserting ? `${id}-images` : undefined}
      onClick={() => setInserting(!inserting)}
    >
      <ImageSquareIcon aria-hidden="true" />
      {t("campaignEmailInsertImage")}
    </Button>
  );
  return (
    <div className="space-y-2">
      {format === "markdown" ? (
        <MarkdownField
          id={id}
          label={label}
          value={body}
          onChange={onChange}
          action={action}
          writeOnly
          textBox={{ ...describe, className: TEXT_BOX }}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={id}>{label}</Label>
            {action}
          </div>
          <Textarea
            {...describe}
            id={id}
            value={body}
            spellCheck={false}
            className={`${TEXT_BOX} font-mono`}
            onChange={(event) => onChange(event.target.value)}
          />
        </>
      )}
      {inserting && !readOnly && (
        <div ref={images} id={`${id}-images`}>
          <EmailImageInsert
            id={`${id}-alt`}
            campaignId={campaignId}
            attached={files}
            onInsert={insert}
            onClose={() => {
              setInserting(false);
              trigger.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
