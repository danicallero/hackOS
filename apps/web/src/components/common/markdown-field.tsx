"use client";

import {
  continueList,
  insertLink,
  type Selection,
  type TextEdit,
  toggleHeading,
  toggleList,
  toggleWrap,
} from "@hackos/shared/markdown-edit";
import { LinkSimpleIcon } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/csr/ListBullets";
import { TextBIcon } from "@phosphor-icons/react/dist/csr/TextB";
import { TextHIcon } from "@phosphor-icons/react/dist/csr/TextH";
import { TextItalicIcon } from "@phosphor-icons/react/dist/csr/TextItalic";
import { useLayoutEffect, useRef, useState } from "react";
import { Markdown } from "@/components/common/markdown";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TOOLS = [
  ["markdownBold", TextBIcon, (text: string, at: Selection) => toggleWrap(text, at, "**")],
  ["markdownItalic", TextItalicIcon, (text: string, at: Selection) => toggleWrap(text, at, "*")],
  ["markdownHeading", TextHIcon, (text: string, at: Selection) => toggleHeading(text, at, 2)],
  ["markdownList", ListBulletsIcon, (text: string, at: Selection) => toggleList(text, at, false)],
  ["markdownLink", LinkSimpleIcon, insertLink],
] as const;

/** H48, H69: same editing rules as the app. */
export function MarkdownField({
  id,
  label,
  value,
  onChange,
  placeholder,
  action,
  bare = false,
  writeOnly = false,
  textBox: { className, ...textBox } = {},
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  action?: React.ReactNode;
  /** The view's title is then the visible label. */
  bare?: boolean;
  /** For text that this preview would not show as it will be: the caller has its own. */
  writeOnly?: boolean;
  /** For its size, `readOnly` and what describes it. */
  textBox?: Pick<
    React.ComponentProps<typeof Textarea>,
    "className" | "readOnly" | "aria-invalid" | "aria-describedby"
  >;
}) {
  const { t } = useLocale();
  const [preview, setPreview] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<Selection | null>(null);

  // A rewritten value moves the cursor to the end, so the selection is restored after it.
  useLayoutEffect(() => {
    if (!pending.current) return;
    textarea.current?.focus();
    textarea.current?.setSelectionRange(pending.current.start, pending.current.end);
    pending.current = null;
  });

  const selection = () => ({
    start: textarea.current?.selectionStart ?? value.length,
    end: textarea.current?.selectionEnd ?? value.length,
  });

  function apply(edit: TextEdit) {
    pending.current = edit.selection;
    onChange(edit.text);
  }

  return (
    <div className="space-y-2">
      {bare ? (
        <Label htmlFor={id} className="sr-only">
          {label}
        </Label>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={id}>{label}</Label>
          {action}
        </div>
      )}
      <div
        className={cn("flex flex-wrap items-center justify-between gap-2", bare && "border-b pb-2")}
      >
        <div className="flex gap-0.5">
          {TOOLS.map(([key, Icon, edit]) => (
            <IconButton
              key={key}
              label={t(key)}
              variant="ghost"
              disabled={preview || textBox.readOnly}
              onClick={() => apply(edit(value, selection()))}
            >
              <Icon className="size-4" />
            </IconButton>
          ))}
        </div>
        {!writeOnly && (
          <fieldset className="flex gap-1">
            {[false, true].map((mode) => (
              <Button
                key={String(mode)}
                type="button"
                variant={preview === mode ? "secondary" : "ghost"}
                aria-pressed={preview === mode}
                onClick={() => setPreview(mode)}
              >
                {t(mode ? "preview" : "markdownWrite")}
              </Button>
            ))}
          </fieldset>
        )}
        {bare && action}
      </div>
      {preview ? (
        <Markdown className={cn("text-sm", bare ? "min-h-64 py-2" : "min-h-24 border-y py-2")}>
          {value}
        </Markdown>
      ) : (
        <Textarea
          {...textBox}
          ref={textarea}
          id={id}
          value={value}
          placeholder={placeholder}
          className={cn(
            "min-h-24",
            className,
            bare &&
              "min-h-64 resize-none border-0 bg-transparent px-0 shadow-none hover:border-0 focus-visible:ring-0",
          )}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (textBox.readOnly || e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
              return;
            const at = selection();
            const typed = `${value.slice(0, at.start)}\n${value.slice(at.end)}`;
            const edit = continueList(value, typed, at);
            if (!edit) return;
            e.preventDefault();
            apply(edit);
          }}
        />
      )}
    </div>
  );
}
