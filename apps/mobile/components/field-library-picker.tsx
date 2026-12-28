import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { CheckRow } from "@/components/check-row";
import { ActionButton, Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PickerSheet } from "@/components/picker-sheet";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { colors } from "@/theme/colors";
import { CHEVRON_SIZE, type } from "@/theme/tokens";
import { useInk } from "./form-ink";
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
  const ink = useInk();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ id: number; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<Error | null>(null);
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
        if (!controller.signal.aborted) setLoadError(toError(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [libraryId, retry]);
  const allNames = [...new Set([...items.map((item) => item.name), ...value])];
  async function propose(name: string, clearQuery: () => void) {
    if (!libraryId || !name || busy) return;
    setBusy(true);
    try {
      const item = await apiFetch<{ id: number; name: string }>(
        `/api/form-libraries/${libraryId}/proposals`,
        {
          method: "POST",
          ...jsonBody({ name }),
        },
      );
      setItems((items) => [...items.filter((entry) => entry.id !== item.id), item]);
      onChange([...new Set([...value, item.name])]);
      clearQuery();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("requestError")), () => {
        void propose(name, clearQuery);
      });
    } finally {
      setBusy(false);
    }
  }
  const heading = title ?? t("fieldLibrarySearch");
  const shown = value.length ? value.join(", ") : t("fieldLibrarySearch");
  const valueColor = value.length ? colors.label : ink.placeholder;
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
            tintColor={ink.tertiaryLabel}
            size={CHEVRON_SIZE}
            weight="semibold"
            accessible={false}
          />
        </PressableFeedback>
      )}
      {open ? (
        <PickerSheet
          title={heading}
          searchPlaceholder={t("fieldLibrarySearch")}
          onClose={() => setOpen(false)}
        >
          {(query, clearQuery) => {
            const typed = query.trim();
            const needle = typed.toLocaleLowerCase();
            const names = allNames.filter((name) => name.toLocaleLowerCase().includes(needle));
            return (
              <>
                {loading ? <RequestFeedback loading compact /> : null}
                {!loading && !loadError && names.length === 0 ? <NoResultsState inline /> : null}
                {loadError ? (
                  <RequestFeedback
                    error={loadError}
                    message={t("requestError")}
                    onRetry={() => {
                      setLoadError(null);
                      setRetry((value) => value + 1);
                    }}
                  />
                ) : null}
                {names.length > 0 ? (
                  <Section>
                    {names.map((name, index) => (
                      <View key={name}>
                        {index > 0 ? <Separator /> : null}
                        <CheckRow
                          role="checkbox"
                          label={name}
                          selected={value.includes(name)}
                          disabled={disabled || busy}
                          onPress={() =>
                            onChange(
                              value.includes(name)
                                ? value.filter((entry) => entry !== name)
                                : [...value, name],
                            )
                          }
                        />
                      </View>
                    ))}
                  </Section>
                ) : null}
                {typed && !items.some((item) => item.name.toLocaleLowerCase() === needle) ? (
                  <ActionButton
                    style={{ alignSelf: "flex-start" }}
                    label={t("fieldLibraryAdd", { name: typed })}
                    disabled={disabled || busy}
                    onPress={() => void propose(typed, clearQuery)}
                  />
                ) : null}
              </>
            );
          }}
        </PickerSheet>
      ) : null}
    </>
  );
}
