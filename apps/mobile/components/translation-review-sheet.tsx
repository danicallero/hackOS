import type { Language } from "@hackos/shared/locale";
import { filledLanguages } from "@hackos/shared/translation";
import { useCallback, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { ActionButton, Section } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  type ReviewedText,
  type ReviewText,
  recordReviewed,
  suggestTranslations,
} from "@/lib/translations";
import { useRead } from "@/lib/use-read";
import { colors, space, type } from "@/theme";

const LANGUAGE_LABELS: Record<Language, MessageKey> = {
  es: "spanishTag",
  gl: "galicianTag",
  en: "englishTag",
};

interface PendingText {
  id: string;
  key: string;
  label: string;
  source: Language;
  sourceText: string;
  target: Language;
  current: string;
  draft: string;
}

const asError = (cause: unknown) => (cause instanceof Error ? cause : new Error(String(cause)));

/** H50: nothing reaches the form until someone approves it here. */
export function TranslationReviewSheet({
  texts,
  onApply,
  onClose,
}: {
  texts: ReviewText[];
  onApply: (approved: ReviewedText[]) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [requested] = useState(() =>
    texts.filter((text) => filledLanguages(text.values).length > 0),
  );
  const [pending, setPending] = useState<PendingText[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const read = useCallback(() => suggestTranslations(requested), [requested]);
  const suggestions = useRead(read, (results) =>
    setPending(
      results.flatMap(({ key, source, missing, outdated, suggestions: drafts }) => {
        const text = requested.find((item) => item.key === key);
        if (!text || !source) return [];
        return [...missing, ...outdated].map((target) => ({
          id: `${key}:${target}`,
          key,
          label: text.label,
          source,
          sourceText: text.values[source],
          target,
          current: text.values[target],
          draft: drafts[target] ?? text.values[target],
        }));
      }),
    ),
  );

  async function approve(items: PendingText[]) {
    setSaving(true);
    setError(null);
    try {
      await recordReviewed(
        items.map(({ source, sourceText, target, draft }) => ({
          source,
          sourceText,
          target,
          targetText: draft.trim(),
        })),
      );
      onApply(items.map(({ key, target, draft }) => ({ key, target, text: draft.trim() })));
      const rest = (pending ?? []).filter((item) => !items.includes(item));
      setPending(rest);
      if (rest.length === 0) onClose();
    } catch (cause) {
      setError(asError(cause));
    } finally {
      setSaving(false);
    }
  }

  const write = (id: string, draft: string) =>
    setPending(
      (current) => current?.map((item) => (item.id === id ? { ...item, draft } : item)) ?? null,
    );
  const ready = (pending ?? []).filter((item) => item.draft.trim() !== "");

  return (
    <TitledGlassSheet title={t("translationsTitle")} onClose={onClose}>
      {suggestions.error ? (
        <RequestFeedback error={suggestions.error} onRetry={suggestions.retry} />
      ) : pending === null ? (
        <RequestFeedback loading />
      ) : null}
      {error ? <RequestFeedback error={error} message={t("couldNotApproveTranslation")} /> : null}
      {pending?.length === 0 ? (
        <Text style={{ ...type.body, color: colors.secondaryLabel, textAlign: "center" }}>
          {t("noPendingTranslations")}
        </Text>
      ) : null}
      {pending?.map((item) => {
        const name = `${item.label}, ${t(LANGUAGE_LABELS[item.target])}`;
        return (
          <Section key={item.id} title={name}>
            <View style={{ gap: space.md, padding: space.lg }}>
              <Text selectable style={{ ...type.footnote, color: colors.secondaryLabel }}>
                {item.sourceText}
              </Text>
              {item.current.trim() !== "" && item.current.trim() !== item.draft.trim() ? (
                <Text
                  selectable
                  style={{
                    ...type.footnote,
                    color: colors.secondaryLabel,
                    textDecorationLine: "line-through",
                  }}
                >
                  {item.current}
                </Text>
              ) : null}
              <TextInput
                accessibilityLabel={name}
                editable={!saving}
                multiline
                onChangeText={(draft) => write(item.id, draft)}
                style={{ ...type.body, color: colors.label, minHeight: 44 }}
                value={item.draft}
              />
              <ActionButton
                label={t("approveTranslationOf", { text: name })}
                disabled={saving || item.draft.trim() === ""}
                onPress={() => void approve([item])}
              />
            </View>
          </Section>
        );
      })}
      {ready.length > 1 ? (
        <ActionButton
          variant="filled"
          label={t("approveAllTranslations", { count: String(ready.length) })}
          busy={saving}
          onPress={() => void approve(ready)}
        />
      ) : null}
    </TitledGlassSheet>
  );
}
