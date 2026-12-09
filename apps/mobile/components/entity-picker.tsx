import { useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  LayoutAnimation,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { SheetModal } from "@/components/app-sheet";
import {
  AVATAR,
  EntityAvatar,
  EntityChoices,
  type PickerEntity,
} from "@/components/entity-choices";
import { type Ink, InkContext, useInk } from "@/components/form-ink";
import { GlassView } from "@/components/glass-view";
import { NativeFormSheet } from "@/components/native-form-sheet";
import { FloatingGlassButton, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet, SearchField } from "@/components/searchable-picker";
import { SortableList } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

export type { PickerEntity };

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

const SEARCH_MIN = 2;
const SEARCH_DELAY_MS = 250;

function EntityText({ entity }: { entity: PickerEntity }) {
  const ink = useInk();
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <View style={{ flex: 1, gap: space.hair, minWidth: 0 }}>
      <Text
        numberOfLines={accessibilityText ? undefined : 1}
        style={{ color: ink.label, fontSize: type.body.fontSize }}
      >
        {entity.name}
      </Text>
      {entity.detail ? (
        <Text
          numberOfLines={1}
          style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}
        >
          {entity.detail}
        </Text>
      ) : null}
    </View>
  );
}

const REMOVE_ACTION_WIDTH = 88;

const ROW_CHANGE = LayoutAnimation.create(260, "easeInEaseOut", "opacity");

/** Only one row stays swiped open, as in UIKit's lists. */
let openRow: SwipeableMethods | null = null;

/**
 * The red grows with the swipe, so it only ever fills what the row has uncovered, and a row
 * without a fill never shows it through its text.
 */
function RemoveAction({
  translation,
  label,
  onPress,
}: {
  translation: SharedValue<number>;
  label: string;
  onPress: () => void;
}) {
  const revealed = useAnimatedStyle(() => ({ width: Math.max(0, -translation.value) }));
  return (
    <View style={{ width: REMOVE_ACTION_WIDTH }}>
      <Animated.View
        style={[
          {
            backgroundColor: colors.destructive,
            bottom: 0,
            overflow: "hidden",
            position: "absolute",
            right: 0,
            top: 0,
          },
          revealed,
        ]}
      >
        <Pressable
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={onPress}
          style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
        >
          <SymbolView
            accessible={false}
            name="trash.fill"
            size={22}
            tintColor={colors.accentText}
          />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** Swiping a chosen row left uncovers its remove button. */
function SwipeToRemove({
  name,
  label,
  disabled,
  onRemove,
  contentStyle,
  children,
}: {
  name: string;
  label: string;
  disabled: boolean;
  onRemove: () => void;
  contentStyle?: ViewStyle;
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const { row } = useInk();
  return (
    <Swipeable
      ref={swipeable}
      enabled={!disabled}
      containerStyle={{ width: "100%" }}
      friction={1}
      overshootRight={false}
      rightThreshold={REMOVE_ACTION_WIDTH / 2}
      onSwipeableOpenStartDrag={() => {
        if (openRow !== swipeable.current) openRow?.close();
        openRow = swipeable.current;
      }}
      renderRightActions={(_, translation) => (
        <RemoveAction
          translation={translation}
          label={label}
          // Left open, so the row leaves from where it is instead of springing back first.
          onPress={onRemove}
        />
      )}
    >
      <View
        accessible
        accessibilityLabel={name}
        accessibilityActions={[{ name: "delete", label }]}
        onAccessibilityAction={() => onRemove()}
        style={[
          { alignItems: "center", backgroundColor: row, flexDirection: "row", gap: space.md },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </Swipeable>
  );
}

/**
 * H48, H50, H59, H61: the one control for choosing accounts, companies and loose names. The
 * heading carries add and, where order matters, reorder; the card lists what is chosen with an
 * avatar, name and detail, and holds the add row while it is empty. Adding opens a sheet with search where a tap chooses or un-chooses. With `onAddText`, a name that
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
  /** Enables reordering: the list order is meaningful (speakers). */
  onReorder?: (order: PickerEntity[]) => void;
  emptyLabel?: string;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const [open, setOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const sortable = Boolean(onReorder) && items.length > 1;
  const reordering = sortable && sorting;
  // Adding and removing slide the rows and resize the card instead of snapping.
  const reducedMotion = useReducedMotion();
  const keys = items
    .map((entity) => entity.key)
    .sort((a, b) => a.localeCompare(b))
    .join();
  const shownKeys = useRef(keys);
  if (shownKeys.current !== keys) {
    shownKeys.current = keys;
    if (!reducedMotion) LayoutAnimation.configureNext(ROW_CHANGE);
  }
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

  const rowHeight = Math.round(68 * Math.max(1, useWindowDimensions().fontScale));
  const chosenRow = (entity: PickerEntity) => (
    <>
      {entity.kind === "plain" ? null : <EntityAvatar entity={entity} />}
      <EntityText entity={entity} />
      {pending === `remove:${entity.key}` ? (
        <View style={{ alignItems: "center", minWidth: 44 }}>
          <AppActivityIndicator size="small" color={colors.destructive} />
        </View>
      ) : null}
    </>
  );
  const removable = (entity: PickerEntity, content: ReactNode, style?: ViewStyle) => (
    <SwipeToRemove
      name={entity.name}
      contentStyle={style}
      label={`${t("pickerRemove")}: ${entity.name}`}
      disabled={pending !== null || entity.locked === true}
      onRemove={() => void run(`remove:${entity.key}`, () => onRemove(entity))}
    >
      {content}
    </SwipeToRemove>
  );
  const headerButton = (
    icon: "arrow.up.arrow.down" | "plus" | "checkmark",
    label: string,
    onPress: () => void,
  ) => (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ alignItems: "center", height: 44, justifyContent: "center", width: 48 }}
    >
      <SymbolView accessible={false} name={icon} size={20} tintColor={ink.label} />
    </PressableFeedback>
  );

  return (
    <>
      <View style={{ gap: space.sm }}>
        <View
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: space.md,
            minHeight: 44,
            paddingLeft: space.lg,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ ...type.headline, color: ink.secondaryLabel, flex: 1 }}
          >
            {title}
          </Text>
          {items.length ? (
            <GlassView
              colorScheme={ink.scheme}
              glassEffectStyle="regular"
              isInteractive
              style={{ borderRadius: radius.full, flexDirection: "row" }}
            >
              {reordering ? (
                headerButton("checkmark", t("confirm"), () => setSorting(false))
              ) : (
                <>
                  {sortable
                    ? headerButton("arrow.up.arrow.down", t("pickerReorder"), () =>
                        setSorting(true),
                      )
                    : null}
                  {headerButton("plus", addLabel, () => setOpen(true))}
                </>
              )}
            </GlassView>
          ) : null}
        </View>
        <Section>
          {items.length === 0 ? (
            <PressableFeedback
              feedback="row"
              accessibilityRole="button"
              accessibilityLabel={addLabel}
              onPress={() => setOpen(true)}
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: space.md,
                minHeight: rowHeight,
                paddingHorizontal: space.lg,
              }}
            >
              <View
                style={{
                  alignItems: "center",
                  backgroundColor: ink.glass,
                  borderRadius: radius.full,
                  height: AVATAR,
                  justifyContent: "center",
                  width: AVATAR,
                }}
              >
                <SymbolView accessible={false} name="plus" size={20} tintColor={ink.label} />
              </View>
              <Text style={{ color: ink.label, fontSize: type.body.fontSize }}>{addLabel}</Text>
            </PressableFeedback>
          ) : null}
          {reordering && onReorder ? (
            <SortableList
              keys={items.map((entity) => entity.key)}
              height={rowHeight}
              handleSide="trailing"
              separatorInset={space.lg + AVATAR + space.md}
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
                return entity ? (
                  <View
                    style={{
                      alignItems: "center",
                      flex: 1,
                      flexDirection: "row",
                      gap: space.md,
                      paddingLeft: space.lg,
                    }}
                  >
                    {chosenRow(entity)}
                  </View>
                ) : null;
              }}
            />
          ) : (
            items.map((entity, index) => (
              <View key={entity.key}>
                {index === 0 ? null : (
                  <Separator
                    inset={entity.kind === "plain" ? space.lg : space.lg + AVATAR + space.md}
                  />
                )}
                {removable(entity, chosenRow(entity), {
                  minHeight: rowHeight,
                  paddingHorizontal: space.lg,
                  paddingVertical: space.xs,
                })}
              </View>
            ))
          )}
          {items.length === 0 && emptyLabel ? (
            <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
              <Text style={{ color: ink.secondaryLabel, fontSize: type.compact.fontSize }}>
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
      </View>
      {open ? (
        <EntityPickerSheet
          title={title}
          searchPlaceholder={searchPlaceholder}
          items={items}
          source={source}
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
  onClose: () => void;
  onToggle: (entity: PickerEntity, chosen: boolean) => Promise<void>;
  onAddText?: (name: string) => Promise<void>;
}

/**
 * The same sheet as the topic and challenge pickers: on iOS a native sheet route, so the system
 * search sits above the keyboard. Opened from a form on a painted backdrop it is the glass one.
 * Android's editor is itself a modal, so the picker is one too.
 */
function EntityPickerSheet(props: PickerSheetProps) {
  // The route is drawn outside this tree, so the form's ink travels with its content.
  const ink: Ink = useInk();
  if (process.env.EXPO_OS === "ios") {
    return (
      <NativeFormSheet
        content={
          <InkContext.Provider value={ink}>
            <EntityPickerRoute {...props} />
          </InkContext.Provider>
        }
        onClose={props.onClose}
        route={ink.sheetTint ? "/glass-sheet" : "/form-sheet"}
      />
    );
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
      <SearchedChoices {...props} query={query} onClearQuery={() => setQuery("")} />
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
          <SearchedChoices {...props} query={query} onClearQuery={() => setQuery("")} />
        </ScrollView>
      </View>
    </SheetModal>
  );
}

function SearchedChoices({
  items,
  source,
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
  const trimmed = query.trim();
  const remote = source.type === "search";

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
      <EntityChoices
        // Too short to search the server: the sheet lists what is chosen.
        query={remote && trimmed.length < SEARCH_MIN ? "" : trimmed}
        options={source.type === "search" ? found : (source.options ?? [])}
        selected={items}
        serverFiltered={remote}
        loading={source.type === "search" ? searching : source.options === null}
        failed={searchError !== null}
        pictured
        onToggle={onToggle}
        add={
          canAddText
            ? {
                title: t("pickerAddNamed", { name: trimmed }),
                detail: t("pickerNotInHackos"),
                onPress: () => void onAddText?.(trimmed).then(onClearQuery),
              }
            : undefined
        }
      />
    </>
  );
}
