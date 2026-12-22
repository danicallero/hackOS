"use client";

// H50

import type { Language } from "@hackos/shared/locale";
import {
  filledLanguages,
  type LocalizedValues,
  type TextTranslation,
  TRANSLATION_SOURCE_ORDER,
} from "@hackos/shared/translation";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { TranslateIcon } from "@phosphor-icons/react/dist/csr/Translate";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import { useTranslationAvailable } from "@/hooks/use-translation-available";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  canTranslateTexts,
  type ReviewedText,
  type ReviewText,
  translationsApi,
} from "@/lib/translations";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

type ReviewState = Pick<TextTranslation, "source" | "missing" | "outdated">;

const LANGUAGE_LABELS: Record<Language, MessageKey> = {
  es: "spanishTag",
  gl: "galicianTag",
  en: "englishTag",
};

const withReviewed = (values: LocalizedValues, reviewed: ReviewedText[]): LocalizedValues => ({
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
  onApprove: (approved: ReviewedText[]) => Promise<void>;
}) {
  const { t } = useLocale();
  const [texts, setTexts] = useState(() =>
    initialTexts.filter((text) => filledLanguages(text.values).length > 0),
  );
  const [review, setReview] = useState<ReadonlyMap<string, ReviewState>>(states ?? new Map());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reopened, setReopened] = useState<ReadonlySet<string>>(new Set());
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(canSuggest);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const requested = useRef(texts);

  const load = useCallback(async () => {
    if (requested.current.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const result = await translationsApi.suggest(
        requested.current.map(({ key, values, detectSource }) => ({ key, values, detectSource })),
      );
      setReview(new Map(result.texts.map((text) => [text.key, text])));
      setDrafts((current) => ({
        ...Object.fromEntries(
          result.texts.flatMap((text) =>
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
  }, []);

  useEffect(() => {
    if (canSuggest) void load();
  }, [canSuggest, load]);

  function isPending(key: string, language: Language): boolean {
    const id = cellId(key, language);
    if (reopened.has(id)) return true;
    if (approved.has(id)) return false;
    const state = review.get(key);
    return Boolean(state?.missing.includes(language) || state?.outdated.includes(language));
  }

  const draftOf = (text: ReviewText, language: Language) =>
    drafts[cellId(text.key, language)] ?? text.values[language];

  const pending = texts.flatMap((text) =>
    TRANSLATION_SOURCE_ORDER.filter(
      (language) => isPending(text.key, language) && draftOf(text, language).trim() !== "",
    ).map((language) => ({ text, language })),
  );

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
      const done = changes.map((change) => cellId(change.key, change.target));
      setTexts((current) =>
        current.map((text) => ({
          ...text,
          values: withReviewed(
            text.values,
            changes.filter((change) => change.key === text.key),
          ),
        })),
      );
      setApproved((current) => new Set([...current, ...done]));
      setReopened((current) => new Set([...current].filter((id) => !done.includes(id))));
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotApproveTranslation")), t("toastTranslate"));
    } finally {
      setBusy(null);
    }
  }

  const approveCell = (text: ReviewText, language: Language) =>
    approve(
      wholeLanguages ? pending.filter((cell) => cell.language === language) : [{ text, language }],
      cellId(text.key, language),
    );

  async function retranslate(text: ReviewText, language: Language) {
    const id = cellId(text.key, language);
    setBusy(id);
    try {
      const { texts: results } = await translationsApi.suggest([
        {
          key: text.key,
          values: text.values,
          detectSource: text.detectSource,
          retranslate: [language],
        },
      ]);
      setDrafts((current) => ({ ...current, [id]: results[0]?.suggestions[language] ?? "" }));
      setReopened((current) => new Set([...current, id]));
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotTranslate")), t("toastTranslate"));
    } finally {
      setBusy(null);
    }
  }

  function keepCurrent(text: ReviewText, language: Language) {
    setDrafts((current) => ({
      ...current,
      [cellId(text.key, language)]: text.values[language],
    }));
  }

  function renderCell(text: ReviewText, language: Language) {
    const id = cellId(text.key, language);
    const name = `${text.label} (${t(LANGUAGE_LABELS[language])})`;
    const waiting = isPending(text.key, language);
    const current = text.values[language];
    const draft = draftOf(text, language);
    const isSource = review.get(text.key)?.source === language;
    return (
      <div key={language} lang={language} className="min-w-0">
        <div className="flex min-h-control items-center gap-(--space-related)">
          <span className="type-meta text-muted-foreground">{t(LANGUAGE_LABELS[language])}</span>
          {waiting && current.trim() !== "" && (
            <StatusBadge tone="warning">{t("translationOutdated")}</StatusBadge>
          )}
          {approved.has(id) && !waiting && (
            <StatusBadge tone="success">{t("translationApproved")}</StatusBadge>
          )}
          <span className="ml-auto flex items-center">
            {waiting ? (
              <IconButton
                variant="ghost"
                label={t("approveTranslationOf", { text: name })}
                disabled={busy !== null || draft.trim() === ""}
                loading={busy === id}
                onClick={() => void approveCell(text, language)}
              >
                <CheckIcon aria-hidden="true" className="size-4" />
              </IconButton>
            ) : (
              canSuggest &&
              !isSource && (
                <IconButton
                  variant="ghost"
                  label={t("translateAgain", { text: name })}
                  disabled={busy !== null}
                  loading={busy === id}
                  onClick={() => void retranslate(text, language)}
                >
                  <ArrowsClockwiseIcon aria-hidden="true" className="size-4" />
                </IconButton>
              )
            )}
          </span>
        </div>
        {waiting ? (
          <>
            <Textarea
              aria-label={name}
              value={draft}
              disabled={busy !== null}
              onChange={(event) => setDrafts((all) => ({ ...all, [id]: event.target.value }))}
            />
            {current.trim() !== "" && current.trim() !== draft.trim() && (
              <div className="mt-2 space-y-1">
                <p className="text-muted-foreground text-sm whitespace-pre-wrap wrap-anywhere line-through">
                  {current}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  className="-ml-5.25"
                  disabled={busy !== null}
                  onClick={() => keepCurrent(text, language)}
                >
                  {t("translationKeepCurrent")}
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="py-2 text-sm whitespace-pre-wrap wrap-anywhere">{current}</p>
        )}
      </div>
    );
  }

  const ready = review.size > 0;
  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => {
        if (busy === null) onOpenChange(next);
      }}
      size="expanded"
      icon={TranslateIcon}
      title={title}
      footer={
        pending.length > 0 ? (
          <Button
            type="button"
            loading={busy === "all"}
            disabled={busy !== null || loading}
            onClick={() => void approve(pending, "all")}
          >
            {t("approveAllTranslations", { count: pending.length })}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        )
      }
    >
      <div className="@container space-y-(--page-section-gap)">
        {error !== null && (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotTranslate"))}
            onRetry={canRetry(error) ? () => void load() : undefined}
            retrying={loading}
          />
        )}
        {loading ? (
          <SkeletonRegion>
            <SkeletonRows rows={4} meta />
          </SkeletonRegion>
        ) : (
          ready && (
            <ul className="divide-y">
              {texts.map((text) => (
                <li key={text.key} className="space-y-1 py-4 first:pt-0">
                  <p className="type-label">{text.label}</p>
                  <div className="grid items-start gap-x-4 gap-y-2 @2xl:grid-cols-3">
                    {TRANSLATION_SOURCE_ORDER.map((language) => renderCell(text, language))}
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </SidePanelEditor>
  );
}

/**
 * The review panel of a form: approved texts go back to the form, which saves them with
 * everything else.
 */
export function useFormTranslation(
  texts: () => ReviewText[],
  onApply: (approved: ReviewedText[]) => void,
): { available: boolean; open: () => void; panel: React.ReactNode } {
  const { t } = useLocale();
  const available = useTranslationAvailable();
  const [subject, setSubject] = useState<ReviewText[] | null>(null);
  const presence = useOverlayPresence(subject);
  // Approvals finish after the form has rendered again with newer values.
  const apply = useRef(onApply);
  apply.current = onApply;
  return {
    available,
    open: () => setSubject(texts()),
    panel: presence.value && (
      <TranslationReview
        key={presence.key}
        open={presence.open}
        onOpenChange={(open) => !open && setSubject(null)}
        title={t("toastTranslate")}
        texts={presence.value}
        canSuggest
        onApprove={async (approved) => {
          await translationsApi.reviewed(
            approved.map(({ source, sourceText, target, text }) => ({
              source,
              sourceText,
              target,
              targetText: text,
            })),
          );
          apply.current(approved);
        }}
      />
    ),
  };
}

/** Reviews every text of a form at once, those in closed sections included. */
export function TranslateButton({
  texts,
  onApply,
  disabled = false,
}: {
  texts: ReviewText[];
  onApply: (approved: ReviewedText[]) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const { available, open, panel } = useFormTranslation(() => texts, onApply);
  if (!available) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !canTranslateTexts(texts)}
        onClick={open}
      >
        <TranslateIcon aria-hidden="true" className="size-4" />
        {t("toastTranslate")}
      </Button>
      {panel}
    </>
  );
}

/** For a control that owns one text: its language menu opens the panel. */
export function useTextTranslation({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReviewText["values"];
  onChange: (value: ReviewText["values"]) => void;
}) {
  const texts = [{ key: "text", label, values: value }];
  const { available, open, panel } = useFormTranslation(
    () => texts,
    (approved) => onChange(withReviewed(value, approved)),
  );
  return {
    menuProps: { onTranslate: available && canTranslateTexts(texts) ? open : undefined },
    panel,
  };
}
