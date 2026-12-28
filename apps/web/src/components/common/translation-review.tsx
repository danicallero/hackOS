"use client";

// H50

import type { Language } from "@hackos/shared/locale";
import {
  filledLanguages,
  type LocalizedValues,
  type TextTranslation,
  TRANSLATION_SOURCE_ORDER,
  TranslationDrafts,
  translateAllPlan,
  translationPlan,
} from "@hackos/shared/translation";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type TextEdits, useTextEdits } from "@/hooks/use-text-edits";
import { useTranslationAvailable } from "@/hooks/use-translation-available";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  canTranslateTexts,
  type ReviewedText,
  type ReviewText,
  recordReviewed,
  translationsApi,
} from "@/lib/translations";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

type ReviewState = Pick<TextTranslation, "source" | "missing" | "outdated">;

const LANGUAGE_LABELS: Record<Language, MessageKey> = {
  es: "spanishTag",
  gl: "galicianTag",
  en: "englishTag",
};

export const withReviewed = (
  values: LocalizedValues,
  reviewed: ReviewedText[],
): LocalizedValues => ({
  ...values,
  ...Object.fromEntries(reviewed.map((item) => [item.target, item.text])),
});

const cellId = (key: string, language: Language) => `${key}:${language}`;

export function TranslationReview({
  open,
  onOpenChange,
  title,
  texts: initialTexts,
  states,
  canSuggest,
  wholeLanguages = false,
  kept,
  keepsWritten = false,
  saved = false,
  onContinue,
  onApprove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Read once: mount a new panel for other texts. */
  texts: readonly ReviewText[];
  /** Known beforehand for stored content, so it can be reviewed by hand without a provider. */
  states?: ReadonlyMap<string, ReviewState>;
  canSuggest: boolean;
  /** The record only accepts a language with all its texts. */
  wholeLanguages?: boolean;
  /** Owned by the form, to outlive a review closed by mistake. */
  kept?: TranslationDrafts;
  /** The button for all leaves out what would replace a written text: that one is approved alone. */
  keepsWritten?: boolean;
  /** The record is already saved: what is left can wait. */
  saved?: boolean;
  /** The form waits to be saved: goes on with it, with or without the translations. */
  onContinue?: () => void;
  onApprove: (approved: ReviewedText[]) => Promise<void>;
}) {
  const { t } = useLocale();
  const [texts, setTexts] = useState(() =>
    initialTexts.filter((text) => filledLanguages(text.values).length > 0),
  );
  const [review, setReview] = useState<ReadonlyMap<string, ReviewState>>(states ?? new Map());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Written here by a person, so it may take the place of a written text. */
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(canSuggest);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const requested = useRef(texts);
  const [memory] = useState(() => kept ?? new TranslationDrafts());

  const load = useCallback(async () => {
    if (requested.current.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const { translations, error: failure } = await memory.loadEach(
        requested.current,
        async (changed) =>
          (await translationsApi.suggest(changed.map(({ label: _label, ...text }) => text))).texts,
      );
      setError(failure);
      setReview(new Map(translations.map((text) => [text.key, text])));
      setDrafts((current) => ({
        ...Object.fromEntries(
          translations.flatMap((text) =>
            Object.entries(text.suggestions).map(([language, suggestion]) => [
              cellId(text.key, language as Language),
              suggestion,
            ]),
          ),
        ),
        ...current,
      }));
    } catch (cause) {
      setError(cause);
    } finally {
      setLoading(false);
    }
  }, [memory]);

  useEffect(() => {
    if (canSuggest) void load();
  }, [canSuggest, load]);

  const draftOf = (text: ReviewText, language: Language) =>
    drafts[cellId(text.key, language)] ?? text.values[language];

  const isOutdated = (text: ReviewText, language: Language) =>
    !approved.has(cellId(text.key, language)) &&
    review.get(text.key)?.outdated.includes(language) === true;

  /** An outdated text left as it is can be approved too: someone checked that it still fits. */
  function isPending(text: ReviewText, language: Language): boolean {
    const draft = draftOf(text, language).trim();
    if (draft === "" || review.get(text.key)?.source === language) return false;
    return draft !== text.values[language].trim() || isOutdated(text, language);
  }

  const isAccepted = (language: Language) =>
    !wholeLanguages || texts.every((text) => draftOf(text, language).trim() !== "");

  const pending = texts.flatMap((text) =>
    TRANSLATION_SOURCE_ORDER.filter(
      (language) => isPending(text, language) && isAccepted(language),
    ).map((language) => ({
      text,
      language,
    })),
  );

  const ready = keepsWritten
    ? pending.filter(
        ({ text, language }) =>
          text.values[language].trim() === "" || typed.has(cellId(text.key, language)),
      )
    : pending;

  async function approve(cells: typeof pending, busyId: string) {
    const changes = cells.flatMap(({ text, language }): ReviewedText[] => {
      const source = review.get(text.key)?.source;
      if (!source) return [];
      return [
        {
          key: text.key,
          source,
          sourceText: text.values[source],
          target: language,
          previousText: text.values[language],
          text: draftOf(text, language).trim(),
        },
      ];
    });
    setBusy(busyId);
    try {
      await onApprove(changes);
      memory.approve(changes);
      setTexts((current) =>
        current.map((text) => ({
          ...text,
          values: withReviewed(
            text.values,
            changes.filter((change) => change.key === text.key),
          ),
        })),
      );
      setApproved(
        (current) =>
          new Set([...current, ...changes.map((change) => cellId(change.key, change.target))]),
      );
      if (onContinue && cells === ready) onContinue();
      else if (cells === ready || cells.length === pending.length) onOpenChange(false);
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotApproveTranslation")), t("toastTranslate"));
    } finally {
      setBusy(null);
    }
  }

  const approveCell = (text: ReviewText, language: Language) =>
    approve(
      wholeLanguages ? pending.filter((cell) => cell.language === language) : [{ text, language }],
      `approve:${cellId(text.key, language)}`,
    );

  function write(text: ReviewText, language: Language, draft: string, isTyped: boolean) {
    const id = cellId(text.key, language);
    setTyped(
      (current) => new Set([...current].filter((item) => item !== id).concat(isTyped ? id : [])),
    );
    memory.write(text.key, language, draft);
    setDrafts((current) => ({ ...current, [cellId(text.key, language)]: draft }));
  }

  async function retranslate(text: ReviewText, language: Language) {
    const id = cellId(text.key, language);
    setBusy(id);
    try {
      const { texts: results } = await translationsApi.suggest([
        {
          key: text.key,
          values: text.values,
          detectSource: text.detectSource,
          source: text.source,
          retranslate: [language],
        },
      ]);
      const suggestion = results[0]?.suggestions[language];
      if (suggestion) write(text, language, suggestion, false);
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotTranslate")), t("toastTranslate"));
    } finally {
      setBusy(null);
    }
  }

  function renderSource(text: ReviewText, language: Language) {
    return (
      <div lang={language} className="min-w-0">
        <p className="type-meta text-muted-foreground flex min-h-control items-center">
          {t("translationOriginal", { language: t(LANGUAGE_LABELS[language]) })}
        </p>
        <p className="py-2 text-sm whitespace-pre-wrap wrap-anywhere">{text.values[language]}</p>
      </div>
    );
  }

  function renderTarget(text: ReviewText, language: Language) {
    const id = cellId(text.key, language);
    const name = `${text.label} (${t(LANGUAGE_LABELS[language])})`;
    const waiting = pending.some((cell) => cell.text === text && cell.language === language);
    const current = text.values[language].trim();
    const draft = draftOf(text, language);
    const isReplaced = current !== "" && current !== draft.trim();
    return (
      <div key={language} lang={language} className="min-w-0">
        <div className="flex min-h-control items-center gap-(--space-related)">
          <span className="type-meta text-muted-foreground">{t(LANGUAGE_LABELS[language])}</span>
          {isOutdated(text, language) && (
            <StatusBadge tone="warning">{t("translationOutdated")}</StatusBadge>
          )}
          {approved.has(id) && !waiting && (
            <span className="type-meta text-muted-foreground">{t("translationApproved")}</span>
          )}
        </div>
        <Textarea
          aria-label={name}
          value={draft}
          disabled={busy !== null}
          onChange={(event) => write(text, language, event.target.value, true)}
        />
        {isReplaced && (
          <div className="mt-2 space-y-1">
            <p className="type-meta text-muted-foreground">{t("translationReplaces")}</p>
            <p className="text-muted-foreground text-sm whitespace-pre-wrap wrap-anywhere line-through">
              {current}
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center">
          {waiting && (
            <Button
              type="button"
              variant="ghost"
              flush="start"
              disabled={busy !== null}
              loading={busy === `approve:${id}`}
              onClick={() => void approveCell(text, language)}
            >
              {t("approveTranslation")}
              <span className="sr-only">{name}</span>
            </Button>
          )}
          {canSuggest && (
            <Button
              type="button"
              variant="ghost"
              flush={waiting ? undefined : "start"}
              disabled={busy !== null}
              loading={busy === id}
              onClick={() => void retranslate(text, language)}
            >
              {t("translateAgain")}
              <span className="sr-only">{name}</span>
            </Button>
          )}
          {isReplaced && (
            <Button
              type="button"
              variant="ghost"
              flush={waiting || canSuggest ? undefined : "start"}
              disabled={busy !== null}
              onClick={() => write(text, language, text.values[language], false)}
            >
              {t("translationKeepCurrent")}
              <span className="sr-only">{name}</span>
            </Button>
          )}
        </div>
      </div>
    );
  }

  function renderText(text: ReviewText) {
    const source = review.get(text.key)?.source;
    if (!source) return null;
    return (
      <li key={text.key} className="space-y-1 py-4 first:pt-0">
        <p className="type-label">{text.label}</p>
        <div className="grid items-start gap-x-4 gap-y-2 @2xl:grid-cols-3">
          {renderSource(text, source)}
          {TRANSLATION_SOURCE_ORDER.filter((language) => language !== source).map((language) =>
            renderTarget(text, language),
          )}
        </div>
      </li>
    );
  }

  const isLeaving = pending.length > 0 || (saved && review.size === 0);
  return (
    <Modal
      open={open}
      pending={busy !== null}
      onOpenChange={onOpenChange}
      size="xl"
      icon={SparkleIcon}
      title={title}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={() => (onContinue ? onContinue() : onOpenChange(false))}
          >
            {t(
              onContinue
                ? "saveWithoutTranslating"
                : isLeaving
                  ? saved
                    ? "later"
                    : "cancel"
                  : "close",
            )}
          </Button>
          {ready.length > 0 && (
            <Button
              type="button"
              loading={busy === "all"}
              disabled={busy !== null || loading}
              onClick={() => void approve(ready, "all")}
            >
              {onContinue
                ? t("saveWithTranslations")
                : saved
                  ? t("saveTranslations")
                  : t("approveAllTranslations", { count: ready.length })}
            </Button>
          )}
        </>
      }
    >
      <div className="@container space-y-(--space-within-section)">
        {(saved || onContinue) && (
          <p className="text-muted-foreground text-sm">
            {t(saved ? "savedMissingTranslations" : "unsavedMissingTranslations")}
          </p>
        )}
        {error !== null && (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotTranslate"))}
            error={error}
            onRetry={() => load()}
            retrying={loading}
          />
        )}
        {loading ? (
          <SkeletonRegion>
            <SkeletonRows rows={4} meta />
          </SkeletonRegion>
        ) : (
          review.size > 0 && <ul className="divide-y">{texts.map(renderText)}</ul>
        )}
      </div>
    </Modal>
  );
}

/**
 * The review dialog of a form: approved texts go back to the form, which saves them with
 * everything else.
 */
export function useFormTranslation(
  texts: () => ReviewText[],
  onApply: (approved: ReviewedText[]) => void,
  edits?: TextEdits,
  { keepsWritten = false }: { keepsWritten?: boolean } = {},
): { available: boolean; open: () => void; panel: React.ReactNode } {
  const { t } = useLocale();
  const available = useTranslationAvailable();
  const [subject, setSubject] = useState<ReviewText[] | null>(null);
  const presence = useOverlayPresence(subject);
  const [kept] = useState(() => new TranslationDrafts());
  // Approvals finish after the form has rendered again with newer values.
  const apply = useRef(onApply);
  apply.current = onApply;
  return {
    available,
    open: () =>
      setSubject(
        edits && keepsWritten
          ? translateAllPlan(texts(), edits.of)
          : edits
            ? texts().map((text) => ({ ...text, ...translationPlan(text.values, edits.of(text)) }))
            : texts(),
      ),
    panel: presence.value && (
      <TranslationReview
        key={presence.key}
        open={presence.open}
        onOpenChange={(open) => !open && setSubject(null)}
        title={t("toastTranslate")}
        texts={presence.value}
        canSuggest
        kept={kept}
        keepsWritten={keepsWritten}
        onApprove={async (approved) => {
          await recordReviewed(approved);
          apply.current(approved);
          edits?.clear(kept.approve(approved));
        }}
      />
    ),
  };
}

/** Reviews every text of a form at once, those in closed sections included. */
export function TranslateButton({
  texts,
  onApply,
  edits,
  disabled = false,
}: {
  texts: ReviewText[];
  onApply: (approved: ReviewedText[]) => void;
  /** For a form whose fields have no translate action of their own. */
  edits?: TextEdits;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const { available, open, panel } = useFormTranslation(() => texts, onApply, edits);
  if (!available) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !canTranslateTexts(texts)}
        onClick={open}
      >
        <SparkleIcon aria-hidden="true" className="size-4" />
        {t("toastTranslate")}
      </Button>
      {panel}
    </>
  );
}

/** For a control that owns one text: its language menu opens the dialog. */
export function useTextTranslation({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReviewText["values"];
  onChange: (value: ReviewText["values"]) => void;
}) {
  const edits = useTextEdits();
  const text = { key: "text", label, values: value };
  const { available, open, panel } = useFormTranslation(
    () => [text],
    (approved) => onChange(withReviewed(value, approved)),
    edits,
  );
  return {
    write: (language: Language, next: string) => {
      edits.mark(text.key, language, value[language], next);
      onChange({ ...value, [language]: next });
    },
    menuProps: {
      onTranslate: available && canTranslateTexts([text]) ? open : undefined,
      modified: edits.of(text).length > 0,
    },
    panel,
  };
}
