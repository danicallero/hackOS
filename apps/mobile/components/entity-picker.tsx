import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { type ColorValue, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { SheetModal } from "@/components/app-sheet";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { FloatingGlassButton, Section, Separator } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { NavRow } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { CheckRow, SearchablePickerSheet, SearchField } from "@/components/searchable-picker";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { SORTABLE_HANDLE_WIDTH, SortableList } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";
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
  /** A company's artwork for dark grounds. */
  logoNegativeUrl?: string | null;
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
  logoNegativeUrl?: string | null;
}): PickerEntity => ({
  key: `company:${company.id}`,
  kind: "company",
  name: company.name,
  userId: company.id,
  photoUrl: company.logoUrl ?? null,
  logoNegativeUrl: company.logoNegativeUrl ?? null,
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
      logoNegativeUrl={entity.logoNegativeUrl}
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
  icon: "minus.circle.fill";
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
        size={22}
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
  onReorder,
  emptyLabel,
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
  /** Enables the drag handles: the list order is meaningful (speakers). */
  onReorder?: (order: PickerEntity[]) => void;
  emptyLabel?: string;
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

  const rowHeight = Math.round(60 * Math.max(1, useWindowDimensions().fontScale));
  const chosenRow = (entity: PickerEntity) => (
    <>
      <EntityAvatar entity={entity} />
      <EntityText entity={entity} />
      {pending === `remove:${entity.key}` ? (
        <View style={{ alignItems: "center", minWidth: 44 }}>
          <AppActivityIndicator size="small" color={colors.destructive} />
        </View>
      ) : (
        <IconAction
          label={`${t("pickerRemove")}: ${entity.name}`}
          icon="minus.circle.fill"
          tint={colors.destructive}
          disabled={pending !== null}
          onPress={() => void run(`remove:${entity.key}`, () => onRemove(entity))}
        />
      )}
    </>
  );

  return (
    <>
      <Section title={title}>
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
            paddingHorizontal: space.lg,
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
        {onReorder ? (
          <SortableList
            keys={items.map((entity) => entity.key)}
            height={rowHeight}
            separatorInset={SORTABLE_HANDLE_WIDTH + AVATAR + space.md}
            separateFirst
            rowStyle={{ gap: space.md, paddingRight: space.xs }}
            onReorder={(order) =>
              onReorder(order.flatMap((key) => items.filter((entity) => entity.key === key)))
            }
            handleText={(key, index) => ({
              label: `${t("pickerReorder")}: ${items.find((e) => e.key === key)?.name ?? ""}`,
              position: `${index + 1}/${items.length}`,
              moveUp: t("scheduleMoveUp"),
              moveDown: t("scheduleMoveDown"),
            })}
            renderRow={(key) => {
              const entity = items.find((candidate) => candidate.key === key);
              return entity ? chosenRow(entity) : null;
            }}
          />
        ) : (
          items.map((entity) => (
            <View key={entity.key}>
              <Separator inset={space.lg + AVATAR + space.md} />
              <View
                style={{
                  alignItems: "center",
                  flexDirection: "row",
                  gap: space.md,
                  minHeight: 56,
                  paddingLeft: space.lg,
                  paddingRight: space.xs,
                  paddingVertical: space.xs,
                }}
              >
                {chosenRow(entity)}
              </View>
            </View>
          ))
        )}
        {items.length === 0 && emptyLabel ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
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

interface PickerSheetProps {
  title: string;
  searchPlaceholder: string;
  items: PickerEntity[];
  source: PickerSource;
  pending: string | null;
  onClose: () => void;
  onToggle: (entity: PickerEntity, chosen: boolean) => Promise<void>;
  onAddText?: (name: string) => Promise<void>;
}

/**
 * The same sheet as the topic and challenge pickers: on iOS a native sheet route, so the system
 * search sits above the keyboard. Android's editor is itself a modal, so the picker is one too.
 */
function EntityPickerSheet(props: PickerSheetProps) {
  if (process.env.EXPO_OS === "ios") {
    return <NativeFormSheet content={<EntityPickerRoute {...props} />} onClose={props.onClose} />;
  }
  return <EntityPickerModal {...props} />;
}

function EntityPickerRoute(props: PickerSheetProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  return (
    <SearchablePickerSheet
      title={props.title}
      searchPlaceholder={props.searchPlaceholder}
      query={query}
      onQuery={setQuery}
      hideClose
      onConfirm={() => router.back()}
    >
      <EntityChoices {...props} query={query} onClearQuery={() => setQuery("")} />
    </SearchablePickerSheet>
  );
}

function EntityPickerModal(props: PickerSheetProps) {
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  return (
    <SheetModal animationType="slide" onRequestClose={props.onClose} visible>
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <View style={{ height: 68, justifyContent: "center", paddingHorizontal: 76 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{ ...type.headline, color: colors.label, textAlign: "center" }}
          >
            {props.title}
          </Text>
        </View>
        <FloatingGlassButton
          top={space.lg}
          side="right"
          icon="checkmark"
          accessibilityLabel={t("close")}
          onPress={props.onClose}
        />
        <ScrollView
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            gap: space.xxl,
            padding: space.lg,
            paddingBottom: Math.max(space.xxxl, insets.bottom + space.lg),
          }}
        >
          <SearchField placeholder={props.searchPlaceholder} value={query} onChange={setQuery} />
          <EntityChoices {...props} query={query} onClearQuery={() => setQuery("")} />
        </ScrollView>
      </View>
    </SheetModal>
  );
}

/** Rows still on their way, in the shape of the ones that will replace them. */
function SkeletonChoices() {
  return (
    <SkeletonGroup>
      <View>
        {["58%", "72%", "46%"].map((width) => (
          <View
            key={width}
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.md,
              minHeight: 60,
              paddingHorizontal: space.lg,
            }}
          >
            <View
              style={{
                backgroundColor: colors.hover,
                borderRadius: AVATAR / 2,
                height: AVATAR,
                width: AVATAR,
              }}
            />
            <View style={{ flex: 1, gap: space.sm }}>
              <SkeletonBar width={width as `${number}%`} />
              <SkeletonBar width="40%" height={type.footnote.fontSize} />
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

function EntityChoices({
  items,
  source,
  pending,
  onToggle,
  onAddText,
  query,
  onClearQuery,
}: PickerSheetProps & { query: string; onClearQuery: () => void }) {
  const { t } = useLocale();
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
    const needle = trimmed.toLocaleLowerCase();
    if (source.type === "options") {
      return (source.options ?? []).filter(
        (entity) => !needle || entity.name.toLocaleLowerCase().includes(needle),
      );
    }
    // Before a search, the sheet lists what is already chosen so it can be unticked.
    return needle.length < SEARCH_MIN ? items.filter((item) => item.kind !== "text") : found;
  }, [found, items, source, trimmed]);
  const loading = source.type === "options" ? source.options === null : searching;
  const canAddText =
    Boolean(onAddText) &&
    trimmed.length > 0 &&
    !items.some(
      (item) =>
        item.kind === "text" && item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
    );

  return (
    <>
      {searchError ? <RequestFeedback error={searchError} /> : null}
      {/* Earlier results stay while the next ones load; placeholders only fill an empty list. */}
      {rows.length > 0 || canAddText || loading ? (
        <Section>
          {loading && rows.length === 0 ? <SkeletonChoices /> : null}
          {rows.map((entity, index) => (
            <View key={entity.key}>
              {index > 0 ? <Separator inset={space.lg + AVATAR + space.md} /> : null}
              <CheckRow
                leading={<EntityAvatar entity={entity} />}
                label={entity.name}
                detail={entity.detail ?? undefined}
                selected={chosen.has(entity.key)}
                busy={pending?.endsWith(`:${entity.key}`) ?? false}
                onPress={() => void onToggle(entity, chosen.has(entity.key))}
              />
            </View>
          ))}
          {canAddText ? (
            <>
              {rows.length || loading ? <Separator /> : null}
              <NavRow
                icon="plus.circle"
                chevron={false}
                title={t("pickerAddNamed", { name: trimmed })}
                lines={[t("pickerNotInHackos")]}
                onPress={() => void onAddText?.(trimmed).then(onClearQuery)}
              />
            </>
          ) : null}
        </Section>
      ) : null}
      {!loading &&
      !searchError &&
      rows.length === 0 &&
      !canAddText &&
      (source.type === "options" || trimmed.length >= SEARCH_MIN) ? (
        <NoResultsState />
      ) : null}
    </>
  );
}
