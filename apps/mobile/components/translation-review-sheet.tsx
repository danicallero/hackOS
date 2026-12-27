import type { Language } from "@hackos/shared/locale";
import {
  filledLanguages,
  TRANSLATION_SOURCE_ORDER,
  type TranslationChange,
  type TranslationDrafts,
} from "@hackos/shared/translation";
import { useCallback, useState } from "react";
import { type ColorValue, StyleSheet, Text, type TextStyle, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InkTextInput } from "@/components/ink-text-input";
import { Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { apiErrorText } from "@/lib/api-error-reason";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import {
  type ReviewedText,
  type ReviewText,
  recordReviewed,
  suggestTranslations,
} from "@/lib/translations";
import { useLatestCallback } from "@/lib/use-latest-callback";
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
  /** Someone typed it here, so it may take the place of a written text. */
  isTyped: boolean;
}

/** An outdated text left as it is can be approved too: someone checked that it still fits. */
const isPending = ({ draft, current, isOutdated }: TargetText) =>
  draft.trim() !== "" && (draft.trim() !== current.trim() || isOutdated);

const isLong = (text: string) => text.length > 220 || text.split("\n").length > 5;

function ReferenceText({ children, style }: { children: string; style: TextStyle }) {
  const { t } = useLocale();
  const ink = useInk();
  const [expanded, setExpanded] = useState(!isLong(children));
  return (
    <>
      <Text
        selectable={expanded || SELECTABLE_WHEN_CUT}
        numberOfLines={expanded ? undefined : 4}
        style={style}
      >
        {children}
      </Text>
      {expanded ? null : (
        <TextAction
          label={t("scheduleShowMore")}
          color={ink.action}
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

/** Apart, to take the sheet's ink and not that of the page under it. */
function ReviewNote({ text }: { text: string }) {
  const ink = useInk();
  return (
    <Text style={{ ...type.subhead, color: ink.secondaryLabel, paddingHorizontal: space.lg }}>
      {text}
    </Text>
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
  return (
    <>
      <Separator inset={0} />
      <View
        style={{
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
          ) : item.isOutdated ? (
            <Text style={{ ...type.footnote, color: ink.label }}>{t("translationOutdated")}</Text>
          ) : null}
        </View>
        <InkTextInput
          accessibilityLabel={name}
          editable={!disabled}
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
              color={ink.action}
              disabled={disabled}
              onPress={onApprove}
            />
          ) : null}
          <TextAction
            label={t("translateAgain")}
            accessibilityLabel={`${t("translateAgain")}, ${name}`}
            color={ink.action}
            disabled={disabled}
            onPress={onRetranslate}
          />
          {isReplaced ? (
            <TextAction
              label={t("translationKeepCurrent")}
              accessibilityLabel={`${t("translationKeepCurrent")}, ${name}`}
              color={ink.action}
              disabled={disabled}
              onPress={() => onWrite(item.current)}
            />
          ) : null}
        </View>
      </View>
    </>
  );
}

/** H50: nothing reaches the form until someone approves it here. */
export function TranslationReviewSheet({
  texts,
  drafts,
  tint,
  keepsWritten = false,
  onSave,
  onContinue,
  onApply,
  onClose,
}: {
  texts: ReviewText[];
  /** Owned by the form, to outlive a review closed by mistake. */
  drafts: TranslationDrafts;
  /** The wash of the form that opened it, when it has one. */
  tint?: string;
  /** The button for all leaves out what would replace a written text: that one is approved alone. */
  keepsWritten?: boolean;
  /** For a record already saved: approving saves there, and what is left can wait. */
  onSave?: (changes: TranslationChange[]) => Promise<unknown>;
  /** The form waits to be saved: goes on with it, with or without the translations. */
  onContinue?: () => void;
  onApply: (approved: ReviewedText[]) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [requested] = useState(() =>
    texts.filter((text) => filledLanguages(text.values).length > 0),
  );
  const [targets, setTargets] = useState<TargetText[] | null>(null);
  const [saving, setSaving] = useState(false);

  const [partialError, setPartialError] = useState<Error | null>(null);
  const read = useCallback(async () => {
    setPartialError(null);
    const { translations, error } = await drafts.loadEach(requested, suggestTranslations);
    if (translations.length === 0 && error) throw error;
    return { translations, error };
  }, [drafts, requested]);
  const suggestions = useRead(read, ({ translations, error }) => {
    setPartialError(error ? toError(error) : null);
    setTargets(
      translations.flatMap(({ key, source, outdated, suggestions: suggested }) => {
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
          isTyped: false,
        }));
      }),
    );
  });
  const loadError = suggestions.error ?? partialError;

  async function approve(items: TargetText[]) {
    setSaving(true);
    try {
      const changes = items.map(({ key, source, sourceText, target, current, draft }) => ({
        field: key,
        source,
        sourceText,
        target,
        previousText: current,
        targetText: draft.trim(),
      }));
      if (onSave) await onSave(changes);
      else
        await recordReviewed(
          changes.map(({ field: _field, previousText: _previous, ...pair }) => pair),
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
      if (onContinue && items === ready) onContinue();
      else if (items === ready || items.length === pending.length) onClose();
    } catch (cause) {
      showFailure(cause, t("couldNotApproveTranslation"), () =>
        retryApproval(items === ready ? null : items.map(({ id }) => id)),
      );
    } finally {
      setSaving(false);
    }
  }

  const retryApproval = useLatestCallback((ids: string[] | null) => {
    void approve(ids ? (targets ?? []).filter(({ id }) => ids.includes(id)) : ready);
  });

  async function retranslate(item: TargetText) {
    const text = requested.find(({ key }) => key === item.key);
    if (!text) return;
    setSaving(true);
    try {
      const [result] = await suggestTranslations([
        { ...text, source: item.source, retranslate: [item.target] },
      ]);
      const suggestion = result?.suggestions[item.target];
      if (suggestion) write(item, suggestion, false);
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("couldNotTranslate")), () => {
        void retranslate(item);
      });
    } finally {
      setSaving(false);
    }
  }

  function write({ id, key, target }: TargetText, draft: string, isTyped: boolean) {
    drafts.write(key, target, draft);
    setTargets(
      (current) =>
        current?.map((item) => (item.id === id ? { ...item, draft, isTyped } : item)) ?? null,
    );
  }
  const pending = (targets ?? []).filter(isPending);
  const ready = keepsWritten
    ? pending.filter((item) => item.current.trim() === "" || item.isTyped)
    : pending;

  const later = onContinue
    ? { label: t("saveWithoutTranslating"), onPress: onContinue }
    : { label: t(onSave ? "later" : "close"), onPress: onClose };
  const confirm =
    ready.length > 0
      ? {
          busy: saving,
          label: onContinue
            ? t("saveWithTranslations")
            : onSave
              ? t("saveTranslations")
              : t("approveAllTranslations", { count: String(ready.length) }),
          onPress: () => void approve(ready),
          ...(onSave || onContinue ? { secondary: later } : {}),
        }
      : {
          ...(onContinue || pending.length > 0 || targets === null
            ? later
            : { ...later, label: t("close") }),
          busy: saving,
        };
  const content = (
    <>
      {onSave || onContinue ? (
        <ReviewNote text={t(onSave ? "savedMissingTranslations" : "unsavedMissingTranslations")} />
      ) : null}
      {loadError ? (
        <RequestFeedback
          error={loadError}
          message={t("couldNotTranslate")}
          onRetry={suggestions.retry}
        />
      ) : targets === null ? (
        <RequestFeedback loading />
      ) : null}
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
                onWrite={(draft) => write(item, draft, draft.trim() !== item.current.trim())}
                onRetranslate={() => void retranslate(item)}
                onApprove={() => void approve([item])}
              />
            ))}
          </Section>
        ) : null;
      })}
    </>
  );

  return (
    <TitledGlassSheet
      tint={tint}
      fullHeight
      title={t("translationsTitle")}
      onClose={onClose}
      confirm={confirm}
    >
      {content}
    </TitledGlassSheet>
  );
}
