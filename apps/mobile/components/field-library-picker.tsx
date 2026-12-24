import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { SheetModal } from "@/components/app-sheet";
import { ActionButton, FloatingGlassButton, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { isTransientError } from "@/lib/offline-error";
import { colors } from "@/theme/colors";
import { radius, type } from "@/theme/tokens";
import { SymbolView } from "./symbol";

/** H11/H16. */
export function FieldLibraryPicker({
  libraryId,
  title,
  value,
  onChange,
  disabled,
}: {
  libraryId?: string;
  title?: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ id: number; name: string }[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [proposeError, setProposeError] = useState<Error | null>(null);
  const error = proposeError ?? loadError;
  const [loading, setLoading] = useState(Boolean(libraryId));
  const [retry, setRetry] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry explicitly repeats the catalog request.
  useEffect(() => {
    if (!libraryId) return;
    setLoading(true);
    const controller = new AbortController();
    apiFetch<{ items: { id: number; name: string }[] }>(`/api/form-libraries/${libraryId}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items);
        setLoadError(null);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setLoadError(cause as Error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [libraryId, retry]);
  const names = [...new Set([...items.map((item) => item.name), ...value])].filter((name) =>
    name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  async function propose() {
    if (!libraryId || !query.trim() || busy) return;
    setBusy(true);
    setProposeError(null);
    try {
      const item = await apiFetch<{ id: number; name: string }>(
        `/api/form-libraries/${libraryId}/proposals`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: query.trim() }),
        },
      );
      setItems((items) => [...items.filter((entry) => entry.id !== item.id), item]);
      onChange([...new Set([...value, item.name])]);
      setQuery("");
    } catch (cause) {
      setProposeError(cause as Error);
    } finally {
      setBusy(false);
    }
  }
  const heading = title ?? t("fieldLibrarySearch");
  const shown = value.length ? value.join(", ") : t("fieldLibrarySearch");
  const valueColor = value.length ? colors.label : colors.tertiaryLabel;
  return (
    <>
      {disabled ? (
        <Text style={{ color: valueColor, fontSize: type.body.fontSize }}>{shown}</Text>
      ) : (
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={heading}
          onPress={() => setOpen(true)}
          hitSlop={{ top: 8, bottom: 8 }}
          style={{ alignItems: "center", flexDirection: "row", gap: 12, minHeight: 28 }}
        >
          <Text
            numberOfLines={2}
            style={{ color: valueColor, flex: 1, fontSize: type.body.fontSize }}
          >
            {shown}
          </Text>
          <SymbolView
            name="chevron.right"
            tintColor={colors.tertiaryLabel}
            size={12}
            weight="semibold"
            accessible={false}
          />
        </PressableFeedback>
      )}
      <SheetModal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ backgroundColor: colors.background, flex: 1 }}>
          <ScrollView
            alwaysBounceVertical
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              gap: 16,
              padding: 16,
              paddingBottom: 32,
              paddingTop: 76,
            }}
          >
            <Text
              accessibilityRole="header"
              dynamicTypeRamp="title1"
              style={{ color: colors.label, fontSize: type.title.fontSize, fontWeight: "700" }}
            >
              {heading}
            </Text>
            <TextInput
              accessibilityLabel={t("fieldLibrarySearch")}
              placeholder={t("fieldLibrarySearch")}
              placeholderTextColor={colors.tertiaryLabel}
              value={query}
              onChangeText={setQuery}
              editable={!disabled && !busy}
              autoCapitalize="none"
              style={{
                backgroundColor: colors.surface,
                borderRadius: radius.container,
                color: colors.label,
                fontSize: type.body.fontSize,
                minHeight: 44,
                paddingHorizontal: 16,
              }}
            />
            {loading ? <RequestFeedback loading compact /> : null}
            {!loading && !error && names.length === 0 ? <NoResultsState inline /> : null}
            {error ? <RequestFeedback error={error} message={t("requestError")} /> : null}
            {names.length > 0 ? (
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderCurve: "continuous",
                  borderRadius: radius.container,
                  overflow: "hidden",
                }}
              >
                {names.map((name, index) => (
                  <View key={name}>
                    {index > 0 ? <Separator /> : null}
                    <PressableFeedback
                      feedback="row"
                      accessibilityRole="checkbox"
                      accessibilityLabel={name}
                      accessibilityState={{
                        checked: value.includes(name),
                        disabled: disabled || busy,
                      }}
                      disabled={disabled || busy}
                      onPress={() =>
                        onChange(
                          value.includes(name)
                            ? value.filter((entry) => entry !== name)
                            : [...value, name],
                        )
                      }
                      style={{
                        alignItems: "center",
                        flexDirection: "row",
                        gap: 12,
                        minHeight: 50,
                        paddingHorizontal: 16,
                      }}
                    >
                      <Text style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}>
                        {name}
                      </Text>
                      {value.includes(name) && (
                        <SymbolView
                          name="checkmark"
                          tintColor={colors.accent}
                          size={18}
                          accessible={false}
                        />
                      )}
                    </PressableFeedback>
                  </View>
                ))}
              </View>
            ) : null}
            {query.trim() &&
              !items.some(
                (item) => item.name.toLocaleLowerCase() === query.trim().toLocaleLowerCase(),
              ) && (
                <ActionButton
                  style={{ alignSelf: "flex-start" }}
                  label={t("fieldLibraryAdd", { name: query.trim() })}
                  disabled={disabled || busy}
                  onPress={() => void propose()}
                />
              )}
            {loadError && isTransientError(loadError) && (
              <ActionButton
                style={{ alignSelf: "flex-start" }}
                label={t("fieldLibraryRetry")}
                onPress={() => {
                  setLoadError(null);
                  setRetry((value) => value + 1);
                }}
              />
            )}
          </ScrollView>
          <FloatingGlassButton
            top={16}
            side="right"
            icon="checkmark"
            prominent
            accessibilityLabel={t("close")}
            onPress={() => setOpen(false)}
          />
        </View>
      </SheetModal>
    </>
  );
}
