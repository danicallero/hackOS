import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { CheckRow } from "@/components/check-row";
import { ActionButton, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchField } from "@/components/search-field";
import { ModalSheet } from "@/components/sheet-scaffold";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { isTransientError } from "@/lib/offline-error";
import { toError } from "@/lib/to-error";
import { colors } from "@/theme/colors";
import { radius, type } from "@/theme/tokens";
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
        if (!controller.signal.aborted) setLoadError(toError(cause));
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
          ...jsonBody({ name: query.trim() }),
        },
      );
      setItems((items) => [...items.filter((entry) => entry.id !== item.id), item]);
      onChange([...new Set([...value, item.name])]);
      setQuery("");
    } catch (cause) {
      setProposeError(toError(cause));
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
            size={12}
            weight="semibold"
            accessible={false}
          />
        </PressableFeedback>
      )}
      <ModalSheet visible={open} title={heading} done onClose={() => setOpen(false)}>
        <SearchField
          disabled={disabled || busy}
          onChange={setQuery}
          placeholder={t("fieldLibrarySearch")}
          value={query}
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
      </ModalSheet>
    </>
  );
}
