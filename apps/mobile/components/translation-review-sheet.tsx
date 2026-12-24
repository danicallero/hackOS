import type { Language } from "@hackos/shared/locale";
import {
  filledLanguages,
  TRANSLATION_SOURCE_ORDER,
  type TranslationDrafts,
} from "@hackos/shared/translation";
import { useCallback, useState } from "react";
import { type ColorValue, StyleSheet, Text, TextInput, type TextStyle, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { Section } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { OptionSheet } from "@/components/schedule-form-parts";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  type ReviewedText,
  type ReviewText,
  recordReviewed,
  suggestTranslations,
} from "@/lib/translations";
import { useRead } from "@/lib/use-read";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

const LANGUAGE_LABELS: Record<Language, MessageKey> = {
  es: "spanishTag",
  gl: "galicianTag",
  en: "englishTag",
};

interface TargetText {
  id: string;
  key: string;
  label: string;
  source: Language;
  sourceText: string;
  target: Language;
  current: string;
  draft: string;
  isOutdated: boolean;
  isApproved: boolean;
}

/** An outdated text left as it is can be approved too: someone checked that it still fits. */
const isPending = ({ draft, current, isOutdated }: TargetText) =>
  draft.trim() !== "" && (draft.trim() !== current.trim() || isOutdated);

const asError = (cause: unknown) => (cause instanceof Error ? cause : new Error(String(cause)));

const isLong = (text: string) => text.length > 220 || text.split("\n").length > 5;

function ReferenceText({ children, style }: { children: string; style: TextStyle }) {
  const { t } = useLocale();
  const ink = useInk();
  const [expanded, setExpanded] = useState(!isLong(children));
  return (
    <>
      <Text selectable numberOfLines={expanded ? undefined : 4} style={style}>
        {children}
      </Text>
      {expanded ? null : (
        <TextAction
          label={t("scheduleShowMore")}
          color={ink.scheme ? ink.label : colors.accent}
          onPress={() => setExpanded(true)}
        />
      )}
    </>
  );
}

function TextAction({
  label,
  accessibilityLabel = label,
  color,
  disabled = false,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  color: ColorValue;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ justifyContent: "center", minHeight: MIN_TARGET }}
    >
      <Text style={{ ...type.subhead, color, fontWeight: "600" }}>{label}</Text>
    </PressableFeedback>
  );
}

function OriginalText({ item }: { item: TargetText }) {
  const { t } = useLocale();
  const ink = useInk();
  return (
    <View style={{ gap: space.xs, padding: space.lg }}>
      <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
        {t("translationOriginal", { language: t(LANGUAGE_LABELS[item.source]) })}
      </Text>
      <ReferenceText style={{ ...type.body, color: ink.label }}>{item.sourceText}</ReferenceText>
    </View>
  );
}

function TargetRow({
  item,
  disabled,
  onWrite,
  onRetranslate,
  onApprove,
}: {
  item: TargetText;
  disabled: boolean;
  onWrite: (draft: string) => void;
  onRetranslate: () => void;
  onApprove: () => void;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const name = `${item.label}, ${t(LANGUAGE_LABELS[item.target])}`;
  const isReplaced = item.current.trim() !== "" && item.current.trim() !== item.draft.trim();
  const actionColor = ink.scheme ? ink.label : colors.accent;
  return (
    <View
      style={{
        borderTopColor: ink.separator,
        borderTopWidth: StyleSheet.hairlineWidth,
        gap: space.sm,
        paddingBottom: space.xs,
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
      }}
    >
      <View
        style={{
          columnGap: space.sm,
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
          {t(LANGUAGE_LABELS[item.target])}
        </Text>
        {item.isApproved && !isPending(item) ? (
          <Text style={{ ...type.footnote, color: ink.label }}>{t("translationApproved")}</Text>
        ) : null}
      </View>
      <TextInput
        accessibilityLabel={name}
        editable={!disabled}
        keyboardAppearance={ink.scheme}
        multiline
        onChangeText={onWrite}
        scrollEnabled={false}
        style={{
          ...type.body,
          backgroundColor: ink.scheme ? ink.glass : colors.background,
          borderColor: ink.separator,
          borderCurve: "continuous",
          borderRadius: radius.control,
          borderWidth: StyleSheet.hairlineWidth,
          color: ink.label,
          paddingHorizontal: space.md,
          paddingVertical: space.md,
        }}
        value={item.draft}
      />
      {isReplaced ? (
        <View>
          <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
            {t("translationReplaces")}
          </Text>
          <ReferenceText
            style={{
              ...type.footnote,
              color: ink.secondaryLabel,
              textDecorationLine: "line-through",
            }}
          >
            {item.current}
          </ReferenceText>
        </View>
      ) : null}
      <View style={{ columnGap: space.xl, flexDirection: "row", flexWrap: "wrap" }}>
        {isPending(item) ? (
          <TextAction
            label={t("approveTranslation")}
            accessibilityLabel={`${t("approveTranslation")}, ${name}`}
            color={actionColor}
            disabled={disabled}
            onPress={onApprove}
          />
        ) : null}
        <TextAction
          label={t("translateAgain")}
          accessibilityLabel={`${t("translateAgain")}, ${name}`}
          color={actionColor}
          disabled={disabled}
          onPress={onRetranslate}
        />
        {isReplaced ? (
          <TextAction
            label={t("translationKeepCurrent")}
            accessibilityLabel={`${t("translationKeepCurrent")}, ${name}`}
            color={actionColor}
            disabled={disabled}
            onPress={() => onWrite(item.current)}
          />
        ) : null}
      </View>
    </View>
  );
}

/** H50: nothing reaches the form until someone approves it here. */
export function TranslationReviewSheet({
  texts,
  drafts,
  tint,
  onApply,
  onClose,
}: {
  texts: ReviewText[];
  /** Owned by the form, to outlive a review closed by mistake. */
  drafts: TranslationDrafts;
  /** The wash of the form that opened it, when it has one. */
  tint?: string;
  onApply: (approved: ReviewedText[]) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [requested] = useState(() =>
    texts.filter((text) => filledLanguages(text.values).length > 0),
  );
  const [targets, setTargets] = useState<TargetText[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const read = useCallback(() => drafts.load(requested, suggestTranslations), [drafts, requested]);
  const suggestions = useRead(read, (results) =>
    setTargets(
      results.flatMap(({ key, source, outdated, suggestions: suggested }) => {
        const text = requested.find((item) => item.key === key);
        if (!text || !source) return [];
        return TRANSLATION_SOURCE_ORDER.filter((language) => language !== source).map((target) => ({
          id: `${key}:${target}`,
          key,
          label: text.label,
          source,
          sourceText: text.values[source],
          target,
          current: text.values[target],
          draft: suggested[target] ?? text.values[target],
          isOutdated: outdated.includes(target),
          isApproved: false,
        }));
      }),
    ),
  );

  async function approve(items: TargetText[]) {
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
      setTargets(
        (current) =>
          current?.map((item) =>
            items.some(({ id }) => id === item.id)
              ? { ...item, current: item.draft.trim(), isApproved: true, isOutdated: false }
              : item,
          ) ?? null,
      );
      if (items.length === ready.length) onClose();
    } catch (cause) {
      setError(asError(cause));
    } finally {
      setSaving(false);
    }
  }

  async function retranslate(item: TargetText) {
    const text = requested.find(({ key }) => key === item.key);
    if (!text) return;
    setSaving(true);
    setError(null);
    try {
      const [result] = await suggestTranslations([
        { ...text, source: item.source, retranslate: [item.target] },
      ]);
      const suggestion = result?.suggestions[item.target];
      if (suggestion) write(item, suggestion);
    } catch (cause) {
      setError(asError(cause));
    } finally {
      setSaving(false);
    }
  }

  function write({ id, key, target }: TargetText, draft: string) {
    drafts.write(key, target, draft);
    setTargets(
      (current) => current?.map((item) => (item.id === id ? { ...item, draft } : item)) ?? null,
    );
  }
  const ready = (targets ?? []).filter(isPending);

  const confirm = {
    busy: saving,
    ...(ready.length > 0
      ? {
          label: t("approveAllTranslations", { count: String(ready.length) }),
          onPress: () => void approve(ready),
        }
      : { label: t("close"), onPress: onClose }),
  };
  const content = (
    <>
      {suggestions.error ? (
        <RequestFeedback error={suggestions.error} onRetry={suggestions.retry} />
      ) : targets === null ? (
        <RequestFeedback loading />
      ) : null}
      {error ? <RequestFeedback error={error} message={t("couldNotApproveTranslation")} /> : null}
      {requested.map((text) => {
        const items = targets?.filter((item) => item.key === text.key) ?? [];
        const [first] = items;
        return first ? (
          <Section key={text.key} title={text.label}>
            <OriginalText item={first} />
            {items.map((item) => (
              <TargetRow
                key={item.id}
                item={item}
                disabled={saving}
                onWrite={(draft) => write(item, draft)}
                onRetranslate={() => void retranslate(item)}
                onApprove={() => void approve([item])}
              />
            ))}
          </Section>
        ) : null;
      })}
    </>
  );

  if (tint) {
    return (
      <OptionSheet
        tint={tint}
        icon="sparkles"
        fullHeight
        title={t("translationsTitle")}
        onClose={onClose}
        confirm={confirm}
      >
        {content}
      </OptionSheet>
    );
  }
  return (
    <TitledGlassSheet fullHeight title={t("translationsTitle")} onClose={onClose} confirm={confirm}>
      {content}
    </TitledGlassSheet>
  );
}
