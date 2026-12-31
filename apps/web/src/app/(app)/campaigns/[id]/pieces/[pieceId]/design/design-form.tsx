"use client";

import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import type { CampaignPiece, CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useEffect, useRef } from "react";
import { languageName, useLocale } from "@/lib/i18n";
import { isEditableTarget } from "@/lib/shortcuts";
import { NoLanguage, PieceLanguages, RemoveLanguage, VariantInputs } from "../piece-form";
import { drawable, PreviewError } from "../piece-preview";
import { type PieceDraft, pieceInputId } from "../use-piece-draft";
import { usePiecePreview } from "../use-piece-preview";
import { DesignCanvas } from "./design-canvas";
import { DesignToolbar } from "./design-toolbar";
import type { DesignEditor } from "./use-design-editor";

interface Props {
  piece: CampaignPiece;
  editor: DesignEditor;
  draft: PieceDraft;
  /** With every text and image optional: a piece is seen while it is being made. */
  template: CampaignTemplateSpec;
  language: Language;
  readOnly: boolean;
  /** There is room to lay it out; without it, only its texts and images change. */
  isWide: boolean;
}

/** Before the undo of a toast, which is of something else. */
function useUndoKeys({ undo, redo }: DesignEditor, enabled: boolean) {
  const actions = useRef({ undo, redo });
  actions.current = { undo, redo };
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isEditableTarget(event.target)) {
        return;
      }
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      const isRedo = (key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey);
      const step = isRedo ? actions.current.redo : key === "z" ? actions.current.undo : null;
      if (!step) return;
      event.preventDefault();
      step();
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [enabled]);
}

/** To the words of a new text, to any other new layer, and to the canvas once one is gone. */
function useNextFocus({ next, design }: DesignEditor, language: Language, content: PieceDraft) {
  const latest = useRef({ design, language, content: content.content });
  latest.current = { design, language, content: content.content };
  useEffect(() => {
    if (!next) return;
    const { id } = next;
    if (id === null) {
      document.querySelector<HTMLElement>("[data-design-canvas]")?.focus();
      return;
    }
    const { language: lang, content: texts, design: now } = latest.current;
    const isText = now.layers.some((layer) => layer.id === id && layer.kind === "text");
    const field = pieceInputId({ language: lang, part: "field", name: id });
    const layer = document.querySelector<HTMLElement>(`[data-canvas-layer="${id}"]`);
    if (isText && !texts[lang]?.fields[id]) document.getElementById(field)?.focus();
    else layer?.focus();
  }, [next]);
}

/** #1420, H55: a piece laid out by hand, one language at a time over the same design. */
export function DesignForm({
  onLanguageChange,
  ...props
}: Props & { onLanguageChange: (language: Language) => void }) {
  const { language, draft, readOnly, editor, isWide } = props;
  useUndoKeys(editor, !readOnly && isWide);
  useNextFocus(editor, language, draft);
  const variant = draft.content[language];
  return (
    <PieceLanguages draft={draft} language={language} onLanguageChange={onLanguageChange}>
      {variant ? (
        <DesignWorkspace {...props} variant={variant} />
      ) : (
        <NoLanguage language={language} draft={draft} canAdd={!readOnly} />
      )}
    </PieceLanguages>
  );
}

function DesignWorkspace({
  piece,
  editor,
  draft,
  template,
  language,
  variant,
  readOnly,
  isWide,
}: Props & { variant: CampaignPieceVariant }) {
  const { t } = useLocale();
  const { design, format } = editor;
  const { ready } = drawable(template, variant, []);
  // The canvas already shows a new place, size on the page or opacity by itself.
  const look = JSON.stringify([
    design.background,
    design.layers.map((layer) => ({ ...layer, box: null, size: null, opacity: null })),
  ]);
  const preview = usePiecePreview(piece, { language, format, variant: ready, design, look });
  const editable = !readOnly && isWide;
  return (
    <div className="space-y-3">
      <DesignToolbar editor={editor} editable={editable} />
      {preview.error !== null && <PreviewError error={preview.error} onRetry={preview.retry} />}
      <DesignCanvas
        // What one language says must not be taken for another's while it is drawn.
        key={language}
        editor={editor}
        variant={variant}
        piece={preview.piece}
        title={t("campaignPiecePreviewOf", { language: languageName(language) })}
        isWide={isWide}
        editable={editable}
        onWrite={() => {
          const { selected } = editor;
          if (!selected) return;
          document
            .getElementById(pieceInputId({ language, part: "field", name: selected.id }))
            ?.focus();
        }}
      />
      <p role="status" className="type-meta empty:hidden">
        {preview.updating && t("campaignPiecePreviewUpdating")}
      </p>
      {!isWide && (
        <VariantInputs
          campaignId={piece.campaignId}
          draft={draft}
          readOnly={readOnly}
          language={language}
          template={template}
          variant={variant}
        />
      )}
      {!readOnly && <RemoveLanguage language={language} draft={draft} />}
    </div>
  );
}
