import Stack from "expo-router/stack";
import type { ReactElement, ReactNode } from "react";
import {
  type ColorValue,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  type SwitchProps,
  Text,
  TextInput,
  type TextStyle,
  useColorScheme,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { MenuPopover, type MenuPopoverItem, useMenuPopover } from "@/components/app-menu";
import { ArtDrawing } from "@/components/art-drawing";
import { useInk } from "@/components/form-ink";
import {
  GlassView,
  type GlassViewProps,
  isRealLiquidGlassAvailable,
} from "@/components/glass-view";
import { IosSwitch } from "@/components/ios-switch";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SkeletonBar } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { BRAND_SEARCH_ART } from "@/lib/brand-artwork";
import { type HapticIntent, haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import {
  CONTROL_INSET,
  colors,
  isAccessibilityTextSize,
  MIN_TARGET,
  ROW_MIN_HEIGHT,
  radius,
  space,
  type,
} from "@/theme";
import { androidHeaderShadow, noTextShadow } from "@/theme/android-header";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, CHROME_MIN_FONT_SCALE } from "@/theme/dynamic-type";
import { zIndex } from "@/theme/tokens";

export function Section({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const ink = useInk();
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Text
          selectable
          accessibilityRole="header"
          style={{
            ...type.headline,
            color: ink.secondaryLabel,
            paddingHorizontal: space.lg,
          }}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={{
          backgroundColor: ink.card,
          borderCurve: "continuous",
          borderRadius: radius.container,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
      {footer ? (
        <Text
          selectable
          style={{
            ...type.footnote,
            color: ink.secondaryLabel,
            paddingHorizontal: space.lg,
          }}
        >
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/** Side of the Settings-style tile behind a row's glyph. */
export const ROW_ICON_SIZE = 30;
/** Where a hairline starts under rows that lead with an icon tile: at the label. */
export const ROW_ICON_INSET = space.lg + ROW_ICON_SIZE + space.md;

export function RowIcon({
  name,
  color = colors.accent,
}: {
  name: SymbolViewProps["name"];
  color?: ColorValue;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        alignItems: "center",
        backgroundColor: color,
        borderCurve: "continuous",
        borderRadius: radius.chip - space.hair,
        height: ROW_ICON_SIZE,
        justifyContent: "center",
        width: ROW_ICON_SIZE,
      }}
    >
      <SymbolView accessible={false} name={name} size={17} tintColor={colors.onIconTile} />
    </View>
  );
}

export function Separator({
  inset = space.lg,
  trailingInset = 0,
}: {
  inset?: number;
  trailingInset?: number;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        backgroundColor: ink.separator,
        height: 0.5,
        marginLeft: inset,
        marginRight: trailingInset,
      }}
    />
  );
}

/**
 * React Native's iOS Switch defaults to `alignSelf: "flex-start"`, which
 * overrides a row's `alignItems: "center"` and pins the toggle to the top of
 * any row taller than the switch. Every switch inside a row needs this.
 */
export const SWITCH_IN_ROW_STYLE: ViewStyle = { alignSelf: "center" };

/**
 * The app's one Switch. iOS keeps the native control; Android draws UIKit's
 * switch (`IosSwitch`) instead of Material's. Use this instead of react-native's Switch.
 */
export function AppSwitch(props: SwitchProps) {
  const ink = useInk();
  // UIKit draws the off track from the system appearance, which a dark wash must not change.
  if (Platform.OS !== "android") {
    return ink.scheme === "dark" ? (
      <Switch ios_backgroundColor="rgba(255, 255, 255, 0.32)" {...props} />
    ) : (
      <Switch {...props} />
    );
  }
  return <IosSwitch {...props} />;
}

/** One Settings-style row: label at the leading inset, its control at the trailing one. */
const ROW_STYLE: ViewStyle = {
  alignItems: "center",
  flexDirection: "row",
  gap: space.md,
  minHeight: ROW_MIN_HEIGHT,
  paddingHorizontal: space.lg,
};

/** A row's label and, under it, a one-line subtitle in the secondary footnote (Apple HIG). */
function RowText({
  label,
  detail,
  disabled = false,
}: {
  label: string;
  detail?: string;
  disabled?: boolean;
}) {
  const ink = useInk();
  return (
    <View
      style={{ flex: 1, gap: space.hair, justifyContent: "center", paddingVertical: space.row }}
    >
      <Text style={{ ...type.body, color: disabled ? ink.tertiaryLabel : ink.label }}>{label}</Text>
      {detail ? (
        <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>{detail}</Text>
      ) : null}
    </View>
  );
}

function Disclosure() {
  const ink = useInk();
  return (
    <SymbolView
      name="chevron.right"
      tintColor={ink.tertiaryLabel}
      size={12}
      weight="semibold"
      accessible={false}
      style={{ alignSelf: "center", marginLeft: space.sm }}
    />
  );
}

/** Sets a row's own page (the label side) apart from its control: two targets in one row. */
function RowDivider() {
  const ink = useInk();
  return (
    <View
      style={{
        alignSelf: "stretch",
        backgroundColor: ink.separator,
        marginVertical: space.md,
        width: StyleSheet.hairlineWidth,
      }}
    />
  );
}

/**
 * A settings row whose value is chosen from a menu, drawn as an iOS pull-down value: the value
 * in the secondary label and an up-down chevron, at the trailing inset (Apple HIG, pull-down
 * buttons). `menu` wraps the trigger it is given in the menu itself. `onPress` makes the label
 * side open a page of its own, as in `ToggleRow`.
 */
export function MenuRow({
  label,
  detail,
  value,
  accessibilityLabel,
  onPress,
  menu,
}: {
  label: string;
  detail?: string;
  value: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  menu: (trigger: ReactElement) => ReactNode;
}) {
  const ink = useInk();
  const text = <RowText label={label} detail={detail} />;
  const trigger = (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${value}`}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.xxs,
        justifyContent: "flex-end",
        minHeight: MIN_TARGET,
      }}
    >
      <Text numberOfLines={1} style={{ ...type.body, color: ink.secondaryLabel, flexShrink: 1 }}>
        {value}
      </Text>
      <SymbolView
        accessible={false}
        name="chevron.up.chevron.down"
        size={type.footnote.fontSize}
        weight="medium"
        tintColor={ink.secondaryLabel}
      />
    </View>
  );
  return (
    <View style={ROW_STYLE}>
      {onPress ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityLabel={detail ? `${label}, ${detail}` : label}
          accessibilityRole="button"
          onPress={onPress}
          style={{ alignSelf: "stretch", flex: 1, flexDirection: "row" }}
        >
          {text}
          <Disclosure />
        </PressableFeedback>
      ) : (
        text
      )}
      {onPress ? <RowDivider /> : null}
      {/* The value never squeezes the label below half the row: it ellipsizes instead. */}
      <View style={{ alignItems: "flex-end", flexShrink: 1, maxWidth: "50%" }}>
        {menu(trigger)}
      </View>
    </View>
  );
}

/**
 * A settings row with a trailing switch. `detail` adds a secondary line;
 * `onPress` makes the label side open a detail screen (with a disclosure
 * chevron), set apart from the switch by a hairline (two targets in one row). `busy` blocks the switch
 * while a write is in flight without dimming the label; `disabled` dims both.
 */
export function ToggleRow({
  label,
  value,
  onChange,
  disabled = false,
  busy = false,
  detail,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
  detail?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
}) {
  const text = <RowText label={label} detail={detail} disabled={disabled} />;
  return (
    <View style={ROW_STYLE}>
      {onPress ? (
        <PressableFeedback
          accessibilityLabel={detail ? `${label}, ${detail}` : label}
          accessibilityRole="button"
          onPress={onPress}
          style={{ alignSelf: "stretch", flex: 1, flexDirection: "row" }}
        >
          {text}
          <Disclosure />
        </PressableFeedback>
      ) : (
        text
      )}
      {onPress ? <RowDivider /> : null}
      <AppSwitch
        accessibilityLabel={accessibilityLabel ?? label}
        disabled={disabled || busy}
        onValueChange={onChange}
        style={SWITCH_IN_ROW_STYLE}
        value={value}
      />
    </View>
  );
}

export function InfoRow({
  label,
  value,
  icon,
  iconColor,
  accessoryIcon,
  accessoryColor,
  accessoryLabel,
  valueStyle,
  loading = false,
}: {
  label: string;
  value: string;
  /** The value is still on its way: a shimmering bar stands in for it. */
  loading?: boolean;
  icon?: SymbolViewProps["name"];
  iconColor?: ColorValue;
  accessoryIcon?: SymbolViewProps["name"];
  /** Tint for `accessoryIcon`; defaults to the neutral chevron tint. */
  accessoryColor?: SymbolViewProps["tintColor"];
  /**
   * Accessibility label for `accessoryIcon` when it conveys meaning beyond
   * decoration (e.g. a verification badge) rather than a plain disclosure
   * chevron. Leave unset for chevrons — they stay hidden from VoiceOver.
   */
  accessoryLabel?: string;
  valueStyle?: TextStyle;
}) {
  // At accessibility text sizes the value moves under its label, as in
  // UIKit's value cells: side by side, a fixed-width label squeezed the value
  // to a letter per line.
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const ink = useInk();
  return (
    <View style={[ROW_STYLE, { paddingVertical: space.row }]}>
      {icon ? <RowIcon name={icon} color={iconColor} /> : null}
      <View
        style={
          stacked
            ? { flex: 1, gap: 2 }
            : {
                alignItems: "center",
                columnGap: 12,
                flex: 1,
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                rowGap: 2,
              }
        }
      >
        {/* A value that does not fit beside its label moves whole onto the line below. */}
        <Text selectable style={{ color: ink.label, flexShrink: 1, fontSize: type.body.fontSize }}>
          {label}
        </Text>
        {loading ? (
          <SkeletonBar width={72} height={type.body.fontSize} />
        ) : stacked && !value ? null : (
          <Text
            selectable
            style={[
              stacked
                ? { color: ink.secondaryLabel, fontSize: type.body.fontSize }
                : {
                    color: ink.secondaryLabel,
                    flexShrink: 1,
                    fontSize: type.body.fontSize,
                  },
              valueStyle,
            ]}
          >
            {value}
          </Text>
        )}
      </View>
      {accessoryIcon ? (
        <SymbolView
          name={accessoryIcon}
          tintColor={accessoryColor ?? ink.tertiaryLabel}
          size={accessoryColor ? 18 : 12}
          weight="semibold"
          accessible={!!accessoryLabel}
          accessibilityLabel={accessoryLabel}
        />
      ) : null}
    </View>
  );
}

export function StatusPill({
  children,
  tone = "neutral",
  style,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "destructive";
  /**
   * Defaults to `alignSelf: "flex-start"` so the pill doesn't stretch to
   * fill a parent that defaults to `alignItems: "stretch"` (e.g. a bare
   * flex-wrap row of chips). Pass `{ alignSelf: "center" }` when the pill
   * sits inline as a direct sibling of other centered content (icons,
   * chevrons) in a row that already sets `alignItems: "center"` — otherwise
   * this default overrides that and the pill visibly drifts to the top.
   */
  style?: ViewStyle;
}) {
  const palette = {
    neutral: { background: colors.elevatedSurface, foreground: colors.secondaryLabel },
    accent: { background: colors.accentSurface, foreground: colors.onAccentSurface },
    success: { background: colors.successSurface, foreground: colors.onSuccessSurface },
    warning: { background: colors.warningSurface, foreground: colors.onWarningSurface },
    destructive: {
      background: colors.destructiveSurface,
      foreground: colors.onDestructiveSurface,
    },
  }[tone];
  return (
    <View
      style={[
        {
          alignSelf: "flex-start",
          backgroundColor: palette.background,
          borderCurve: "continuous",
          borderRadius: radius.full,
          paddingHorizontal: 10,
          paddingVertical: 5,
        },
        style,
      ]}
    >
      <Text
        selectable
        style={{ color: palette.foreground, fontSize: type.caption.fontSize, fontWeight: "700" }}
      >
        {children}
      </Text>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  destructive = false,
  variant = "plain",
  icon,
  haptic: hapticIntent = "light",
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  destructive?: boolean;
  variant?: "plain" | "filled" | "outlined";
  icon?: SymbolViewProps["name"];
  haptic?: HapticIntent | false;
  style?: ViewStyle;
  testID?: string;
}) {
  const isDisabled = disabled || busy;
  const filledDestructive = variant === "filled" && destructive;
  const disabledFilledDestructive = filledDestructive && disabled && !busy;
  // On a category wash the page's blue and red sink into the colour: the backdrop's own light
  // tones keep the action legible, as `AuthButton` does there.
  const onWash = Boolean(useInk().scheme);
  const foreground = onWash
    ? variant === "filled"
      ? disabledFilledDestructive
        ? colors.onBackdropTertiary
        : colors.onBackdropInverse
      : destructive
        ? colors.onBackdropDestructive
        : colors.onBackdrop
    : filledDestructive
      ? disabledFilledDestructive
        ? colors.tertiaryLabel
        : colors.destructive
      : variant === "filled"
        ? colors.primaryActionText
        : destructive
          ? colors.destructive
          : colors.accent;
  const filledBackground =
    variant === "filled"
      ? onWash
        ? disabledFilledDestructive
          ? colors.onBackdropTrack
          : destructive
            ? colors.onBackdropDestructive
            : colors.onBackdrop
        : destructive
          ? disabledFilledDestructive
            ? colors.elevatedSurface
            : colors.surface
          : colors.primaryAction
      : undefined;
  return (
    <PressableFeedback
      testID={testID}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      disabled={isDisabled}
      feedback={variant === "plain" ? "opacity" : "scale"}
      haptic={hapticIntent === false ? undefined : hapticIntent}
      onPress={onPress}
      style={[
        {
          alignItems: "center",
          backgroundColor: filledBackground,
          borderColor:
            variant === "outlined" || (filledDestructive && !onWash) ? colors.separator : undefined,
          borderCurve: "continuous",
          borderRadius: variant === "plain" ? 0 : radius.control,
          borderWidth: variant === "outlined" || (filledDestructive && !onWash) ? 1 : 0,
          flexDirection: "row",
          gap: space.sm,
          justifyContent: "center",
          minHeight: 50,
          opacity: busy ? 0.75 : undefined,
          paddingHorizontal: space.lg,
        },
        style,
      ]}
    >
      {busy ? (
        <AppActivityIndicator color={foreground} />
      ) : icon ? (
        <SymbolView name={icon} tintColor={foreground} size={18} accessible={false} />
      ) : null}
      <Text style={[type.callout, { color: foreground, fontWeight: "600" }]}>{label}</Text>
    </PressableFeedback>
  );
}

/**
 * Header used when the native Liquid Glass/search bar is unavailable.
 *
 * Keeping the search trigger and its expanded field in the screen tree is
 * important on iOS 18: a transparent native header still owns that area even
 * when its toolbar items are not rendered reliably. This is the same compact
 * title/search behavior used by Schedule, exposed here so other list screens
 * can share the fallback without recreating the hit targets.
 */
export function LegacyScreenHeader({
  topInset,
  title,
  searchOpen,
  searchQuery,
  onSearchQueryChange,
  onOpenSearch,
  onCloseSearch,
  searchLabel,
  searchPlaceholder,
  cancelLabel,
  leading,
  actions,
  searchEnabled = true,
  showSearchButton = true,
  inlineTitle = false,
  titleFade,
}: {
  topInset: number;
  title: string;
  searchOpen: boolean;
  searchQuery: string;
  onSearchQueryChange: (text: string) => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  searchLabel: string;
  searchPlaceholder: string;
  cancelLabel: string;
  leading?: ReactNode;
  actions: ReactNode;
  /** False hides the search button, for a segment the search does not apply to. */
  searchEnabled?: boolean;
  showSearchButton?: boolean;
  /** A navigation-bar title (17pt) beside the leading item, instead of the 28pt page title. */
  inlineTitle?: boolean;
  /** 0..1, driven by the list's scroll: fades the inline title and a bottom hairline in. */
  titleFade?: SharedValue<number>;
}) {
  const reducedMotion = useReducedMotion();
  const headerTransition = reducedMotion ? undefined : LinearTransition.duration(180);
  const titleFadeStyle = useAnimatedStyle(() => ({ opacity: titleFade ? titleFade.get() : 1 }));
  const hairlineStyle = useAnimatedStyle(() => ({ opacity: titleFade ? titleFade.get() : 0 }));

  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: topInset, zIndex: zIndex.control }}>
      <Animated.View
        key={searchOpen && searchEnabled ? "search" : "actions"}
        entering={reducedMotion ? undefined : FadeIn.duration(180)}
        exiting={reducedMotion ? undefined : FadeOut.duration(120)}
        layout={headerTransition}
      >
        {searchOpen && searchEnabled ? (
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: 8,
              paddingBottom: 4,
              paddingTop: 8,
            }}
          >
            <GlassView
              colorScheme="auto"
              glassEffectStyle="regular"
              style={{ borderRadius: radius.control, flex: 1, height: 40, overflow: "hidden" }}
            >
              <View
                style={{
                  alignItems: "center",
                  flex: 1,
                  flexDirection: "row",
                  gap: 6,
                  paddingHorizontal: 12,
                }}
              >
                <SymbolView
                  accessible={false}
                  name="magnifyingglass"
                  tintColor={colors.tertiaryLabel}
                  size={16}
                />
                <TextInput
                  autoFocus
                  accessibilityLabel={searchLabel}
                  onChangeText={onSearchQueryChange}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={colors.tertiaryLabel}
                  returnKeyType="search"
                  style={{ color: colors.label, flex: 1, fontSize: type.callout.fontSize }}
                  value={searchQuery}
                />
              </View>
            </GlassView>
            <Pressable
              accessibilityLabel={cancelLabel}
              accessibilityRole="button"
              onPress={onCloseSearch}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Text
                style={{ color: colors.accent, fontSize: type.callout.fontSize, fontWeight: "600" }}
              >
                {cancelLabel}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={{
              alignItems: "center",
              flexDirection: "row",
              // Actions that do not fit beside a page title at large text go below it.
              flexWrap: inlineTitle ? "nowrap" : "wrap",
              justifyContent: "space-between",
              paddingBottom: 4,
              paddingTop: 8,
            }}
          >
            <View
              style={{
                alignItems: "center",
                flexBasis: inlineTitle ? 0 : "auto",
                flexGrow: 1,
                flexShrink: 1,
                flexDirection: "row",
                gap: 4,
              }}
            >
              {leading}
              {inlineTitle ? null : (
                <Text
                  style={{ color: colors.label, fontSize: type.title.fontSize, fontWeight: "700" }}
                >
                  {title}
                </Text>
              )}
            </View>
            <View style={{ alignItems: "center", flexDirection: "row", gap: 8 }}>
              {actions}
              {searchEnabled && showSearchButton ? (
                <GlassView
                  colorScheme="auto"
                  glassEffectStyle="regular"
                  isInteractive
                  style={{ borderRadius: radius.full, height: 44, width: 44 }}
                >
                  <LegacyHeaderIconButton
                    icon="magnifyingglass"
                    accessibilityLabel={searchLabel}
                    onPress={onOpenSearch}
                  />
                </GlassView>
              ) : null}
            </View>
            {inlineTitle ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    alignItems: "center",
                    bottom: 0,
                    justifyContent: "center",
                    left: 0,
                    position: "absolute",
                    right: 0,
                    top: 0,
                  },
                  titleFadeStyle,
                ]}
              >
                <Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                  adjustsFontSizeToFit
                  minimumFontScale={CHROME_MIN_FONT_SCALE}
                  style={{ ...type.headline, color: colors.label, maxWidth: "50%" }}
                >
                  {title}
                </Text>
              </Animated.View>
            ) : null}
          </View>
        )}
      </Animated.View>
      {titleFade ? (
        <Animated.View
          pointerEvents="none"
          style={[
            { backgroundColor: colors.separator, height: StyleSheet.hairlineWidth },
            hairlineStyle,
          ]}
        />
      ) : null}
    </View>
  );
}

/** A 44pt icon hit target for {@link LegacyScreenHeader} action groups. */
export function LegacyHeaderIconButton({
  icon,
  accessibilityLabel,
  accessibilityState,
  tintColor,
  onPress,
  iconSize = 19,
  weight = "semibold",
  width = 44,
}: {
  icon: SymbolViewProps["name"];
  accessibilityLabel: string;
  accessibilityState?: { expanded?: boolean; selected?: boolean };
  tintColor?: ColorValue;
  onPress: () => void;
  /** Native bar actions use a larger, regular-weight symbol in a wider slot when grouped. */
  iconSize?: number;
  weight?: SymbolViewProps["weight"];
  width?: number;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      onPress={() => {
        void haptic("light");
        onPress();
      }}
      style={({ pressed }) => ({
        alignItems: "center",
        cursor: "pointer",
        borderRadius: radius.full,
        height: 44,
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
        width,
      })}
    >
      <SymbolView
        accessible={false}
        name={icon}
        tintColor={tintColor ?? colors.label}
        size={iconSize}
        weight={weight}
      />
    </Pressable>
  );
}

/** A bar action in the same 44pt glass circle as {@link LegacyBackButton} (H55). */
export function LegacyGlassIconButton(props: Parameters<typeof LegacyHeaderIconButton>[0]) {
  return (
    <GlassView
      colorScheme="auto"
      glassEffectStyle="regular"
      isInteractive
      style={{ borderRadius: radius.full, height: 44, width: 44 }}
    >
      <LegacyHeaderIconButton {...props} />
    </GlassView>
  );
}

/** The circular glass back control shared by every Android custom header. */
export function LegacyBackButton({ onPress }: { onPress: () => void }) {
  const { t } = useLocale();
  return (
    <GlassView
      colorScheme="auto"
      glassEffectStyle="regular"
      isInteractive
      style={{ borderRadius: radius.full, height: 44, width: 44 }}
    >
      <LegacyHeaderIconButton
        accessibilityLabel={t("back")}
        icon="chevron.left"
        onPress={onPress}
      />
    </GlassView>
  );
}

/** Fixed Android header height below the status bar; content starts at `insets.top + this + 16`. */
const ANDROID_DETAIL_HEADER_BAR = 60;

/** Top padding that clears {@link AndroidDetailHeader}. */
export function useAndroidDetailHeaderInset(): number {
  return useAndroidTopInset() + ANDROID_DETAIL_HEADER_BAR + 16;
}

function truncateHeaderTitle(title: string): string {
  // Android's Text ellipsize can wrap before applying the tail ellipsis between two
  // fixed-size icon buttons, so the title is cut deterministically.
  const maxCharacters = 22;
  return title.length > maxCharacters ? `${title.slice(0, maxCharacters - 1)}…` : title;
}

/**
 * The Android detail header (activity detail, project): a circular back button, a bold
 * title and an optional trailing action, drawn in the screen instead of the native bar.
 * The screen sets `headerShown: false` and pads its content with
 * {@link useAndroidDetailHeaderInset}.
 */
export function AndroidDetailHeader({
  title,
  onBack,
  trailing,
}: {
  title: string;
  onBack: () => void;
  trailing?: ReactNode;
}) {
  const topInset = useAndroidTopInset();
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.background,
        flexDirection: "row",
        gap: 8,
        height: topInset + ANDROID_DETAIL_HEADER_BAR,
        left: 0,
        paddingBottom: 4,
        paddingHorizontal: 16,
        paddingTop: topInset + 8,
        position: "absolute",
        right: 0,
        ...androidHeaderShadow,
        top: 0,
        zIndex: zIndex.control,
      }}
    >
      <LegacyBackButton onPress={onBack} />
      <Text
        ellipsizeMode="tail"
        numberOfLines={1}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        adjustsFontSizeToFit
        minimumFontScale={CHROME_MIN_FONT_SCALE}
        selectable
        style={[
          noTextShadow,
          {
            color: colors.label,
            flex: 1,
            flexBasis: 0,
            fontSize: type.title2.fontSize,
            fontWeight: "700",
            flexShrink: 1,
            height: 30,
            includeFontPadding: false,
            lineHeight: 30,
            minWidth: 0,
            overflow: "hidden",
            width: 0,
          },
        ]}
      >
        {truncateHeaderTitle(title)}
      </Text>
      {trailing}
    </View>
  );
}

/**
 * The visible trigger inside a `MenuView`. The menu owns the press: on
 * Android it wraps its child in its own Pressable, and on iOS a SwiftUI Menu
 * hosts it, so a Pressable child takes the touch first and the menu never
 * opens. Keep this a plain accessible view (#935).
 */
export function MenuTriggerIcon({
  icon,
  accessibilityLabel,
  accessibilityState,
  tintColor,
  disabled = false,
  size = 44,
  iconSize = 19,
  weight = "semibold",
}: {
  icon: SymbolViewProps["name"];
  accessibilityLabel: string;
  accessibilityState?: { expanded?: boolean; selected?: boolean };
  tintColor?: ColorValue;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
  weight?: SymbolViewProps["weight"];
}) {
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ ...accessibilityState, disabled }}
      style={{
        alignItems: "center",
        height: size,
        justifyContent: "center",
        opacity: disabled ? 0.45 : 1,
        width: size,
      }}
    >
      <SymbolView
        accessible={false}
        name={icon}
        tintColor={tintColor ?? colors.label}
        size={iconSize}
        weight={weight}
      />
    </View>
  );
}

/** Android fallback for H25/H26 roster filtering: native menu triggers are not
 * consistently clickable inside the legacy header's composed glass surface.
 * The popover is the shared iOS-style `MenuPopover` (components/app-menu.tsx). */
export function AndroidFilterMenu({
  accessibilityLabel,
  items,
  onSelect,
  children,
  align = "right",
  closeOnSelect = true,
}: {
  accessibilityLabel: string;
  items: MenuPopoverItem[];
  onSelect: (id: string) => void;
  children?: ReactNode;
  align?: "left" | "right";
  closeOnSelect?: boolean;
}) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();

  return (
    <>
      <View ref={trigger} collapsable={false} style={{ flex: 1 }}>
        <PressableFeedback
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          accessibilityState={{ expanded: visible }}
          onPress={open}
          style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
        >
          {children ?? (
            <SymbolView
              name="line.3.horizontal.decrease"
              tintColor={
                items.some((item) => item.selected) && !items[0]?.selected
                  ? colors.accent
                  : colors.label
              }
              size={19}
              weight="semibold"
            />
          )}
        </PressableFeedback>
      </View>
      <MenuPopover
        align={align}
        anchor={anchor}
        visible={visible}
        items={items}
        onClose={close}
        onSelect={(id) => {
          onSelect(id);
          if (closeOnSelect || items.find((item) => item.id === id)?.closes) close();
        }}
      />
    </>
  );
}

/**
 * Screen-chrome action that joins the native iOS toolbar and falls back to
 * the established floating glass control on compact widths and platforms
 * without SF toolbar icons. Use floating controls directly when the action
 * belongs to a camera or modal surface rather than to navigation.
 */
export function AdaptiveToolbarButton({
  top,
  side = "left",
  icon,
  tintColor,
  colorScheme = "auto",
  accessibilityLabel,
  accessibilityState,
  disabled = false,
  onPress,
}: {
  top: number;
  side?: "left" | "right";
  icon: Extract<SymbolViewProps["name"], string>;
  tintColor?: SymbolViewProps["tintColor"];
  colorScheme?: GlassViewProps["colorScheme"];
  accessibilityLabel: string;
  accessibilityState?: { selected?: boolean; busy?: boolean };
  disabled?: boolean;
  onPress: () => void;
}) {
  if (process.env.EXPO_OS === "ios" && isRealLiquidGlassAvailable()) {
    return (
      <Stack.Toolbar placement={side}>
        <Stack.Toolbar.Button
          accessibilityLabel={accessibilityLabel}
          disabled={disabled}
          icon={icon}
          onPress={onPress}
          selected={accessibilityState?.selected}
          tintColor={tintColor}
        />
      </Stack.Toolbar>
    );
  }

  return (
    <FloatingGlassButton
      top={top}
      side={side}
      icon={icon}
      tintColor={tintColor}
      colorScheme={colorScheme}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/** Floating chrome-less icon button for camera and modal surfaces. */
export function FloatingGlassButton({
  top,
  side = "left",
  icon,
  tintColor,
  colorScheme = "auto",
  accessibilityLabel,
  accessibilityState,
  disabled = false,
  onPress,
}: {
  top: number;
  side?: "left" | "right";
  icon: SymbolViewProps["name"];
  tintColor?: SymbolViewProps["tintColor"];
  /** Camera surfaces pass "dark" so the non-Liquid-Glass (Android, iOS <26)
      opaque fallback doesn't turn into a white pill over the viewfinder. */
  colorScheme?: GlassViewProps["colorScheme"];
  accessibilityLabel: string;
  accessibilityState?: { selected?: boolean; busy?: boolean };
  disabled?: boolean;
  onPress: () => void;
}) {
  const inset = useSideInsets();
  return (
    <GlassView
      colorScheme={colorScheme}
      glassEffectStyle="regular"
      isInteractive
      style={{
        borderRadius: radius.full,
        height: 44,
        position: "absolute",
        top,
        width: 44,
        zIndex: zIndex.viewerControl,
        ...(side === "left"
          ? { left: CONTROL_INSET + inset.left }
          : { right: CONTROL_INSET + inset.right }),
      }}
    >
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={accessibilityState}
        disabled={disabled}
        onPress={onPress}
        style={{
          alignItems: "center",
          flex: 1,
          justifyContent: "center",
          cursor: disabled ? "auto" : "pointer",
          borderRadius: radius.full,
          opacity: disabled ? 0.4 : 1,
        }}
      >
        <SymbolView name={icon} tintColor={tintColor ?? colors.label} size={19} weight="semibold" />
      </Pressable>
    </GlassView>
  );
}

/**
 * Fill colors for a small input dialog (note, code entry) over a dimmed
 * page. Light mode keeps the grouped page tone with white fields; in dark
 * mode the grouped page is black, so the card steps up to the surface tone
 * and its field to the elevated one, or the card vanishes into the dim.
 */
export function useDialogCardColors(): { card: ColorValue; field: ColorValue } {
  const dark = useColorScheme() === "dark";
  return {
    card: dark ? colors.surface : colors.background,
    field: dark ? colors.elevatedSurface : colors.surface,
  };
}

/**
 * Android draws edge-to-edge with a transparent status bar, and these
 * header-less tab screens have no native bar to blur their content under —
 * so scrolled rows slide behind the clock. An opaque band of exactly the
 * status-bar inset keeps them hidden instead. No-op on iOS, where the native
 * (large-title) bar already owns that space.
 */
export function AndroidStatusBarScrim({ color = colors.background }: { color?: ColorValue }) {
  const inset = useAndroidTopInset();
  if (inset === 0) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        backgroundColor: color,
        height: inset,
        left: 0,
        position: "absolute",
        right: 0,
        top: 0,
      }}
    />
  );
}

/** Adaptive navigation back action; `top` is used by the non-iOS fallback. */
export function AdaptiveBackButton({
  top,
  colorScheme = "auto",
  tintColor,
  onPress,
}: {
  top: number;
  colorScheme?: GlassViewProps["colorScheme"];
  tintColor?: SymbolViewProps["tintColor"];
  onPress: () => void;
}) {
  const { t } = useLocale();
  return (
    <AdaptiveToolbarButton
      top={top}
      icon="chevron.left"
      colorScheme={colorScheme}
      tintColor={tintColor}
      accessibilityLabel={t("back")}
      onPress={onPress}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  bare = false,
  art,
}: {
  icon: SymbolViewProps["name"];
  /** A drawing in place of the symbol; "no results" states get the search drawing. */
  art?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  bare?: boolean;
}) {
  const drawing =
    art ??
    (icon === "magnifyingglass" && BRAND_SEARCH_ART ? (
      <ArtDrawing kind="search" variants={BRAND_SEARCH_ART} />
    ) : null);
  return (
    <View style={{ alignItems: "center", gap: 10, paddingHorizontal: 32, paddingVertical: 52 }}>
      {drawing ??
        (bare ? (
          <SymbolView name={icon} tintColor={colors.secondaryLabel} size={36} accessible={false} />
        ) : (
          <View
            style={{
              alignItems: "center",
              backgroundColor: colors.surface,
              borderCurve: "continuous",
              borderRadius: radius.container,
              justifyContent: "center",
              minHeight: 64,
              minWidth: 64,
            }}
          >
            <SymbolView
              name={icon}
              tintColor={colors.secondaryLabel}
              size={30}
              accessible={false}
            />
          </View>
        ))}
      <Text
        selectable
        accessibilityRole="header"
        style={{
          color: colors.label,
          fontSize: type.title3.fontSize,
          fontWeight: "700",
          textAlign: "center",
        }}
      >
        {title}
      </Text>
      {description ? (
        <Text
          selectable
          style={{
            color: colors.secondaryLabel,
            fontSize: type.subhead.fontSize,
            lineHeight: 21,
            textAlign: "center",
          }}
        >
          {description}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

/**
 * The prominent labelled action of a page's bar on Android, where iOS draws a native toolbar
 * button (Claim, Mark resolved): a filled pill that sits where the system's header actions do.
 */
export function AndroidHeaderButton({
  label,
  busy = false,
  disabled = false,
  menu,
  onSelect,
  onPress,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  /** Choices (or the confirmation) the press opens instead of acting at once. */
  menu?: MenuPopoverItem[];
  onSelect?: (id: string) => void;
  onPress?: () => void;
}) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <PressableFeedback
          accessibilityLabel={label}
          accessibilityRole="button"
          accessibilityState={{ busy, disabled, expanded: menu ? visible : undefined }}
          disabled={disabled || busy}
          onPress={menu ? open : onPress}
          style={{
            alignItems: "center",
            backgroundColor: colors.primaryAction,
            borderRadius: radius.full,
            justifyContent: "center",
            minHeight: 44,
            opacity: disabled ? 0.45 : 1,
            paddingHorizontal: space.lg,
          }}
        >
          {busy ? (
            <AppActivityIndicator color={colors.primaryActionText} />
          ) : (
            <Text
              numberOfLines={1}
              style={{ ...type.callout, color: colors.primaryActionText, fontWeight: "600" }}
            >
              {label}
            </Text>
          )}
        </PressableFeedback>
      </View>
      {menu ? (
        <MenuPopover
          visible={visible}
          anchor={anchor}
          items={menu}
          onSelect={(id) => {
            close();
            onSelect?.(id);
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}
