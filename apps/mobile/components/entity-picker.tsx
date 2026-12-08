import { useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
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
import { NativeFormSheet } from "@/components/native-form-sheet";
import { FloatingGlassButton, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SearchablePickerSheet, SearchField } from "@/components/searchable-picker";
import { SORTABLE_HANDLE_WIDTH, SortableList } from "@/components/sortable-list";
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";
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
/** Past this, letting go removes the row without a second tap. */
const FULL_SWIPE = REMOVE_ACTION_WIDTH * 1.8;

/**
 * As in Mail: the red grows with the swipe, so it only ever fills what the row has uncovered, and
 * a row without a fill never shows it through its text.
 */
function RemoveAction({
  translation,
  label,
  onArm,
  onPress,
}: {
  translation: SharedValue<number>;
  label: string;
  /** The swipe crossed the point where releasing removes, in either direction. */
  onArm: (armed: boolean) => void;
  onPress: () => void;
}) {
  useAnimatedReaction(
    () => -translation.value > FULL_SWIPE,
    (armed, before) => {
      if (before !== null && armed !== before) runOnJS(onArm)(armed);
    },
  );
  const revealed = useAnimatedStyle(() => ({ width: Math.max(0, -translation.value) }));
  const glyph = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, (-translation.value - 24) / 40)),
  }));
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
          <Animated.View style={glyph}>
            <SymbolView
              accessible={false}
              name="trash.fill"
              size={22}
              tintColor={colors.accentText}
            />
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/**
 * Swiping a chosen row left uncovers its remove button, as in Mail; a full swipe removes it at once.
 */
function SwipeToRemove({
  name,
  label,
  disabled,
  onRemove,
  contentStyle,
  fill,
  children,
}: {
  name: string;
  label: string;
  disabled: boolean;
  onRemove: () => void;
  contentStyle?: ViewStyle;
  /** Inside a sortable row the swipe area takes the space after the handle. */
  fill?: boolean;
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const armed = useRef(false);
  const { row } = useInk();
  const remove = () => {
    armed.current = false;
    swipeable.current?.close();
    onRemove();
  };
  return (
    <Swipeable
      ref={swipeable}
      enabled={!disabled}
      containerStyle={fill ? { alignSelf: "stretch", flex: 1 } : { width: "100%" }}
      friction={1}
      overshootFriction={1}
      rightThreshold={REMOVE_ACTION_WIDTH / 2}
      onSwipeableWillOpen={() => {
        if (armed.current) remove();
      }}
      renderRightActions={(_, translation) => (
        <RemoveAction
          translation={translation}
          label={label}
          onArm={(next) => {
            armed.current = next;
            if (next) void haptic("selection");
          }}
          onPress={remove}
        />
      )}
    >
      <View
        accessible
        accessibilityLabel={name}
        accessibilityActions={[{ name: "delete", label }]}
        onAccessibilityAction={() => onRemove()}
        style={[
          {
            alignItems: "center",
            backgroundColor: row,
            flexDirection: "row",
            gap: space.md,
          },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </Swipeable>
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
  const ink = useInk();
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
      {entity.kind === "plain" ? null : <EntityAvatar entity={entity} />}
      <EntityText entity={entity} />
      {pending === `remove:${entity.key}` ? (
        <View style={{ alignItems: "center", minWidth: 44 }}>
          <AppActivityIndicator size="small" color={colors.destructive} />
        </View>
      ) : null}
    </>
  );
  const removable = (entity: PickerEntity, content: ReactNode, style?: ViewStyle, fill = false) => (
    <SwipeToRemove
      name={entity.name}
      contentStyle={style}
      fill={fill}
      label={`${t("pickerRemove")}: ${entity.name}`}
      disabled={pending !== null || entity.locked === true}
      onRemove={() => void run(`remove:${entity.key}`, () => onRemove(entity))}
    >
      {content}
    </SwipeToRemove>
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
          <View style={{ alignItems: "center", width: items.length && !onReorder ? AVATAR : 20 }}>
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
              return entity
                ? removable(entity, chosenRow(entity), { flex: 1, minHeight: rowHeight }, true)
                : null;
            }}
          />
        ) : (
          items.map((entity) => (
            <View key={entity.key}>
              <Separator
                inset={entity.kind === "plain" ? space.lg : space.lg + AVATAR + space.md}
              />
              {removable(entity, chosenRow(entity), {
                minHeight: 56,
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
