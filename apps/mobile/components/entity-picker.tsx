import { useEffect, useMemo, useRef, useState } from "react";
import {
  type ColorValue,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { SheetModal } from "@/components/app-sheet";
import { FloatingGlassButton, Section, Separator } from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/** What the picker lists: an account, a company, or a name typed by hand that has no account. */
export interface PickerEntity {
  /** Stable and unique across kinds, e.g. `user:7`, `company:3`, `text:12`. */
  key: string;
  kind: "person" | "company" | "text";
  name: string;
  /** Second line: an email, or "Not in hackOS" for a typed name. */
  detail?: string | null;
  userId?: number;
  photoUrl?: string | null;
}

export const personEntity = (person: {
  id: number;
  email?: string | null;
  name: string | null;
  surname: string | null;
  photoUrl?: string | null;
}): PickerEntity => ({
  key: `user:${person.id}`,
  kind: "person",
  name: [person.name, person.surname].filter(Boolean).join(" ").trim() || person.email || "",
  detail: person.email ?? null,
  userId: person.id,
  // Candidates carry no photo URL: the account photo route answers for any account that has one.
  photoUrl: person.photoUrl ?? `/api/users/${person.id}/photo`,
});

export const companyEntity = (company: {
  id: number;
  name: string;
  logoUrl?: string | null;
}): PickerEntity => ({
  key: `company:${company.id}`,
  kind: "company",
  name: company.name,
  userId: company.id,
  photoUrl: company.logoUrl ?? null,
});

/** Where candidates come from: a server search as the user types, or a list already in hand. */
export type PickerSource =
  | { type: "search"; search: (query: string) => Promise<PickerEntity[]> }
  | { type: "options"; options: PickerEntity[] | null };

const AVATAR = 40;
const SEARCH_MIN = 2;
const SEARCH_DELAY_MS = 250;

function EntityAvatar({ entity, size = AVATAR }: { entity: PickerEntity; size?: number }) {
  return (
    <PersonAvatar
      size={size}
      userId={entity.userId}
      name={entity.name}
      uri={entity.photoUrl ?? null}
      kind={entity.kind === "company" ? "sponsor" : "person"}
    />
  );
}

function EntityText({ entity }: { entity: PickerEntity }) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <View style={{ flex: 1, gap: space.hair, minWidth: 0 }}>
      <Text
        numberOfLines={accessibilityText ? undefined : 1}
        style={{ color: colors.label, fontSize: type.body.fontSize }}
      >
        {entity.name}
      </Text>
      {entity.detail ? (
        <Text
          numberOfLines={1}
          style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}
        >
          {entity.detail}
        </Text>
      ) : null}
    </View>
  );
}

function IconAction({
  label,
  icon,
  tint,
  disabled,
  onPress,
}: {
  label: string;
  icon: "chevron.up" | "chevron.down" | "minus.circle.fill";
  tint?: ColorValue;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={{
        alignItems: "center",
        justifyContent: "center",
        minHeight: 44,
        minWidth: 36,
        opacity: disabled ? 0.3 : 1,
      }}
    >
      <SymbolView
        accessible={false}
        name={icon}
        size={icon === "minus.circle.fill" ? 22 : 16}
        tintColor={tint ?? colors.secondaryLabel}
        weight="semibold"
      />
    </PressableFeedback>
  );
}

/**
 * H48, H50, H59, H61: the one control for choosing accounts, companies and loose names. A grouped
 * card leads with an accent "Add…" row, then lists what is chosen with an avatar, name and detail;
 * "Add…" opens a sheet with search where a tap chooses or un-chooses. With `onAddText`, a name that
 * has no account can be typed and added too. Handlers may be async: the row shows progress and a
 * failure is reported in the card.
 */
export function EntityPicker({
  title,
  addLabel,
  searchPlaceholder,
  items,
  source,
  onAdd,
  onAddText,
  onRemove,
  onMove,
  emptyLabel,
  flat = false,
}: {
  title: string;
  addLabel: string;
  searchPlaceholder: string;
  items: PickerEntity[];
  source: PickerSource;
  onAdd: (entity: PickerEntity) => void | Promise<void>;
  /** Enables adding a typed name that is not an account. */
  onAddText?: (name: string) => void | Promise<void>;
  onRemove: (entity: PickerEntity) => void | Promise<void>;
  /** Enables the order controls: the list order is meaningful (speakers). */
  onMove?: (from: number, to: number) => void;
  emptyLabel?: string;
  /** Rows on the page, no card: for a picker nested inside another group. */
  flat?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  async function run(key: string, action: () => void | Promise<void>) {
    if (pending) return;
    setPending(key);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("Failed"));
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Section title={title} flat={flat}>
        <PressableFeedback
          feedback="row"
          accessibilityRole="button"
          accessibilityLabel={addLabel}
          onPress={() => setOpen(true)}
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.md,
            minHeight: 52,
            paddingHorizontal: flat ? 0 : space.lg,
          }}
        >
          <View style={{ alignItems: "center", width: AVATAR }}>
            <SymbolView
              accessible={false}
              name="plus"
              size={22}
              tintColor={colors.accent}
              weight="regular"
            />
          </View>
          <Text style={{ color: colors.accent, fontSize: type.body.fontSize }}>{addLabel}</Text>
        </PressableFeedback>
        {items.map((entity, index) => (
          <View key={entity.key}>
            <Separator inset={(flat ? 0 : space.lg) + AVATAR + space.md} />
            <View
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: space.md,
                minHeight: 56,
                paddingLeft: flat ? 0 : space.lg,
                paddingRight: space.xs,
                paddingVertical: space.xs,
              }}
            >
              <EntityAvatar entity={entity} />
              <EntityText entity={entity} />
              {pending === `remove:${entity.key}` ? (
                <View style={{ alignItems: "center", minWidth: 44 }}>
                  <AppActivityIndicator size="small" color={colors.destructive} />
                </View>
              ) : (
                <>
                  {onMove ? (
                    <>
                      <IconAction
                        label={`${t("scheduleMoveUp")}: ${entity.name}`}
                        icon="chevron.up"
                        disabled={index === 0 || pending !== null}
                        onPress={() => onMove(index, index - 1)}
                      />
                      <IconAction
                        label={`${t("scheduleMoveDown")}: ${entity.name}`}
                        icon="chevron.down"
                        disabled={index === items.length - 1 || pending !== null}
                        onPress={() => onMove(index, index + 1)}
                      />
                    </>
                  ) : null}
                  <IconAction
                    label={`${t("pickerRemove")}: ${entity.name}`}
                    icon="minus.circle.fill"
                    tint={colors.destructive}
                    disabled={pending !== null}
                    onPress={() => void run(`remove:${entity.key}`, () => onRemove(entity))}
                  />
                </>
              )}
            </View>
          </View>
        ))}
        {items.length === 0 && emptyLabel ? (
          <View style={{ paddingHorizontal: flat ? 0 : space.lg, paddingBottom: space.md }}>
            <Text style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}>
              {emptyLabel}
            </Text>
          </View>
        ) : null}
        {error ? (
          <View style={{ padding: space.lg }}>
            <RequestFeedback error={error} />
          </View>
        ) : null}
      </Section>
      {open ? (
        <EntityPickerSheet
          title={title}
          searchPlaceholder={searchPlaceholder}
          items={items}
          source={source}
          pending={pending}
          onClose={() => setOpen(false)}
          onToggle={(entity, chosen) =>
            run(`${chosen ? "remove" : "add"}:${entity.key}`, () =>
              chosen ? onRemove(entity) : onAdd(entity),
            )
          }
          onAddText={onAddText ? (name) => run(`text:${name}`, () => onAddText(name)) : undefined}
        />
      ) : null}
    </>
  );
}

function EntityPickerSheet({
  title,
  searchPlaceholder,
  items,
  source,
  pending,
  onClose,
  onToggle,
  onAddText,
}: {
  title: string;
  searchPlaceholder: string;
  items: PickerEntity[];
  source: PickerSource;
  pending: string | null;
  onClose: () => void;
  onToggle: (entity: PickerEntity, chosen: boolean) => Promise<void>;
  onAddText?: (name: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PickerEntity[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<Error | null>(null);
  const request = useRef(0);
  const chosen = useMemo(() => new Set(items.map((item) => item.key)), [items]);
  const trimmed = query.trim();

  useEffect(() => {
    if (source.type !== "search") return;
    const current = ++request.current;
    if (trimmed.length < SEARCH_MIN) {
      setFound([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      source
        .search(trimmed)
        .then((results) => {
          if (current !== request.current) return;
          setFound(results);
          setSearchError(null);
        })
        .catch((cause) => {
          if (current !== request.current) return;
          setFound([]);
          setSearchError(cause instanceof Error ? cause : new Error("Search failed"));
        })
        .finally(() => {
          if (current === request.current) setSearching(false);
        });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [source, trimmed]);

  const rows = useMemo(() => {
    if (source.type === "search") return found;
    const needle = trimmed.toLocaleLowerCase();
    return (source.options ?? []).filter(
      (entity) => !needle || entity.name.toLocaleLowerCase().includes(needle),
    );
  }, [found, source, trimmed]);
  const loading = source.type === "options" ? source.options === null : searching;
  const textExists = items.some(
    (item) => item.kind === "text" && item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
  );

  return (
    <SheetModal animationType="slide" onRequestClose={onClose} visible>
      <View style={{ backgroundColor: colors.surface, flex: 1 }}>
        <View style={{ height: 68, justifyContent: "center", paddingHorizontal: 76 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              ...type.headline,
              color: colors.label,
              paddingTop: space.md,
              textAlign: "center",
            }}
          >
            {title}
          </Text>
        </View>
        <FloatingGlassButton
          top={space.lg}
          side="left"
          icon="xmark"
          accessibilityLabel={t("close")}
          onPress={onClose}
        />
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.background,
            borderCurve: "continuous",
            borderRadius: radius.full,
            flexDirection: "row",
            gap: space.sm,
            marginBottom: space.md,
            marginHorizontal: space.lg,
            minHeight: 44,
            paddingHorizontal: space.md,
          }}
        >
          <SymbolView
            accessible={false}
            name="magnifyingglass"
            size={16}
            tintColor={colors.tertiaryLabel}
          />
          <TextInput
            accessibilityLabel={searchPlaceholder}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            onChangeText={setQuery}
            placeholder={t("pickerSearch")}
            placeholderTextColor={colors.tertiaryLabel}
            returnKeyType="search"
            value={query}
            style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize, minHeight: 44 }}
          />
          {query.length > 0 ? (
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel={t("cancel")}
              onPress={() => setQuery("")}
              hitSlop={8}
            >
              <SymbolView
                accessible={false}
                name="xmark.circle.fill"
                size={18}
                tintColor={colors.tertiaryLabel}
              />
            </PressableFeedback>
          ) : null}
        </View>
        <ScrollView
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: Math.max(space.xxxl, insets.bottom + space.lg) }}
        >
          {onAddText && trimmed.length > 0 && !textExists ? (
            <>
              <PickerRow
                icon="person.badge.plus"
                title={t("pickerAddNamed", { name: trimmed })}
                detail={t("pickerNotInHackos")}
                busy={pending === `text:${trimmed}`}
                disabled={pending !== null}
                onPress={() =>
                  void onAddText(trimmed).then(() => {
                    setQuery("");
                  })
                }
              />
              <Separator inset={space.lg + AVATAR + space.md} />
            </>
          ) : null}
          {rows.map((entity, index) => {
            const isChosen = chosen.has(entity.key);
            return (
              <View key={entity.key}>
                {index > 0 ? <Separator inset={space.lg + AVATAR + space.md} /> : null}
                <PickerRow
                  entity={entity}
                  checked={isChosen}
                  busy={pending === `add:${entity.key}` || pending === `remove:${entity.key}`}
                  disabled={pending !== null}
                  onPress={() => void onToggle(entity, isChosen)}
                />
              </View>
            );
          })}
          {loading ? (
            <View style={{ alignItems: "center", padding: space.xl }}>
              <AppActivityIndicator size="small" color={colors.accent} />
            </View>
          ) : null}
          {searchError ? (
            <View style={{ padding: space.lg }}>
              <RequestFeedback error={searchError} />
            </View>
          ) : null}
          {!loading &&
          !searchError &&
          rows.length === 0 &&
          (source.type === "options" || trimmed.length >= SEARCH_MIN) &&
          !(onAddText && trimmed.length > 0 && !textExists) ? (
            <Text
              style={{
                color: colors.secondaryLabel,
                fontSize: type.callout.fontSize,
                padding: space.xl,
                textAlign: "center",
              }}
            >
              {t("pickerNoResults")}
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </SheetModal>
  );
}

function PickerRow({
  entity,
  icon,
  title,
  detail,
  checked,
  busy,
  disabled,
  onPress,
}: {
  entity?: PickerEntity;
  icon?: "person.badge.plus";
  title?: string;
  detail?: string;
  checked?: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="button"
      accessibilityLabel={entity ? entity.name : title}
      accessibilityState={{ selected: checked, busy }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 60,
        paddingHorizontal: space.lg,
        paddingVertical: space.xs,
      }}
    >
      {entity ? (
        <>
          <EntityAvatar entity={entity} />
          <EntityText entity={entity} />
        </>
      ) : (
        <>
          <View style={{ alignItems: "center", width: AVATAR }}>
            {icon ? (
              <SymbolView accessible={false} name={icon} size={24} tintColor={colors.accent} />
            ) : null}
          </View>
          <View style={{ flex: 1, gap: space.hair }}>
            <Text style={{ color: colors.accent, fontSize: type.body.fontSize }}>{title}</Text>
            {detail ? (
              <Text style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}>
                {detail}
              </Text>
            ) : null}
          </View>
        </>
      )}
      {busy ? (
        <AppActivityIndicator size="small" color={colors.accent} />
      ) : checked ? (
        <SymbolView
          accessible={false}
          name="checkmark"
          size={18}
          tintColor={colors.accent}
          weight="semibold"
        />
      ) : null}
    </PressableFeedback>
  );
}
