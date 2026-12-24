import Stack from "expo-router/stack";
import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
  type ColorValue,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  type StyleProp,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { MenuPopover, type MenuPopoverItem, useMenuPopover } from "@/components/app-menu";
import { EmptyArt, emptyArt } from "@/components/empty-art";
import { type Ink, useInk } from "@/components/form-ink";
import {
  GlassView,
  type GlassViewProps,
  isRealLiquidGlassAvailable,
} from "@/components/glass-view";
import { IosSwitch } from "@/components/ios-switch";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SkeletonBar } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import type { EmptyArtKind } from "@/lib/brand-artwork";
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

export const ROW_ICON_SIZE = 30;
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
 * RN's iOS Switch defaults to `alignSelf: "flex-start"`, which overrides a row's
 * `alignItems: "center"` in rows taller than the switch.
 */
export const SWITCH_IN_ROW_STYLE: ViewStyle = { alignSelf: "center" };

/** Android draws UIKit's switch (`IosSwitch`) instead of Material's. Use this, not RN's Switch. */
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

const ROW_STYLE: ViewStyle = {
  alignItems: "center",
  flexDirection: "row",
  gap: space.md,
  minHeight: ROW_MIN_HEIGHT,
  paddingHorizontal: space.lg,
};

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

/** `menu` wraps the trigger in the menu; `onPress` makes the label side open a page of its own. */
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
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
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
      <Text
        numberOfLines={stacked ? undefined : 1}
        style={{ ...type.body, color: ink.secondaryLabel, flexShrink: 1 }}
      >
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
    <View
      style={[
        ROW_STYLE,
        stacked ? { alignItems: "stretch", flexDirection: "column", gap: 0 } : null,
      ]}
    >
      {onPress ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityLabel={detail ? `${label}, ${detail}` : label}
          accessibilityRole="button"
          onPress={onPress}
          style={{ alignSelf: "stretch", flex: stacked ? undefined : 1, flexDirection: "row" }}
        >
          {text}
          <Disclosure />
        </PressableFeedback>
      ) : stacked ? (
        <View style={{ flexDirection: "row" }}>{text}</View>
      ) : (
        text
      )}
      {onPress && !stacked ? <RowDivider /> : null}
      {/* The value never squeezes the label below half the row: it ellipsizes instead. */}
      <View
        style={
          stacked
            ? { alignItems: "flex-start" }
            : { alignItems: "flex-end", flexShrink: 1, maxWidth: "50%" }
        }
      >
        {menu(trigger)}
      </View>
    </View>
  );
}

/**
 * `onPress` splits the row into two targets; `busy` blocks the switch without dimming the label,
 * `disabled` dims both.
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
  loading?: boolean;
  icon?: SymbolViewProps["name"];
  iconColor?: ColorValue;
  accessoryIcon?: SymbolViewProps["name"];
  accessoryColor?: SymbolViewProps["tintColor"];
  /** Only when the icon means more than a disclosure chevron, which stays hidden from VoiceOver. */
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
  icon,
  style,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "destructive";
  icon?: SymbolViewProps["name"];
  /**
   * `alignSelf` defaults to "flex-start" so the pill doesn't stretch in a parent that stretches its
   * children. Pass "center" inside an `alignItems: "center"` row, or the pill drifts to the top.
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
          alignItems: "center",
          alignSelf: "flex-start",
          backgroundColor: palette.background,
          borderCurve: "continuous",
          borderRadius: radius.full,
          flexDirection: "row",
          gap: 4,
          paddingHorizontal: 10,
          paddingVertical: 5,
        },
        style,
      ]}
    >
      {icon ? (
        <SymbolView name={icon} tintColor={palette.foreground} size={12} accessible={false} />
      ) : null}
      <Text
        selectable
        style={{ color: palette.foreground, fontSize: type.caption.fontSize, fontWeight: "700" }}
      >
        {children}
      </Text>
    </View>
  );
}

const ACTION_HEIGHT = 50;

type ActionVariant = "plain" | "quiet" | "filled";

function actionColors(ink: Ink, variant: ActionVariant, destructive: boolean) {
  const onWash = Boolean(ink.scheme);
  if (variant === "filled") {
    if (onWash) {
      return {
        fill: colors.onBackdrop,
        foreground: destructive ? colors.destructiveFill : colors.onBackdropInverse,
      };
    }
    return destructive
      ? { fill: colors.destructiveFill, foreground: colors.onBadge }
      : { fill: colors.primaryAction, foreground: colors.primaryActionText };
  }
  const danger = onWash ? colors.onBackdropDestructive : colors.destructiveText;
  if (variant === "quiet") {
    return {
      fill: onWash ? colors.onBackdropCard : colors.quietAction,
      foreground: destructive ? danger : ink.label,
    };
  }
  return {
    fill: undefined,
    foreground: destructive ? danger : onWash ? ink.label : colors.interactiveText,
  };
}

/**
 * Every text button. One `filled` per page; what sits beside it is `quiet`, and an action inside a
 * card or under the main one is `plain`. `glass` is for a button that floats over content.
 */
export function ActionButton({
  label,
  accessibilityLabel = label,
  accessibilityState,
  onPress,
  disabled = false,
  busy = false,
  destructive = false,
  variant = "plain",
  size = "regular",
  glass = false,
  icon,
  haptic: hapticIntent = "light",
  style,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; expanded?: boolean };
  onPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  destructive?: boolean;
  variant?: ActionVariant;
  /** `compact` sits in a row or a bar. */
  size?: "regular" | "compact";
  glass?: boolean;
  icon?: SymbolViewProps["name"];
  haptic?: HapticIntent | false;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const ink = useInk();
  const unavailable = disabled && !busy;
  const { fill, foreground: activeForeground } = actionColors(ink, variant, destructive);
  // Without its tint the glass is pale, where the filled label would not show.
  const foreground = glass && unavailable ? ink.label : activeForeground;
  const button = (
    <PressableFeedback
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ ...accessibilityState, busy }}
      disabled={disabled || busy}
      feedback={variant === "plain" || glass ? "opacity" : "scale"}
      focusRadius={radius.full}
      haptic={hapticIntent === false ? undefined : hapticIntent}
      onPress={onPress}
      style={[
        {
          alignItems: "center",
          backgroundColor: glass ? undefined : fill,
          borderCurve: "continuous",
          borderRadius: radius.full,
          flexDirection: "row",
          flexGrow: glass ? 1 : undefined,
          gap: space.sm,
          justifyContent: "center",
          minHeight: size === "compact" ? MIN_TARGET : ACTION_HEIGHT,
          paddingHorizontal: size === "compact" ? space.lg : space.xl,
          paddingVertical: space.sm,
        },
        glass ? null : style,
      ]}
    >
      {busy ? (
        <AppActivityIndicator color={foreground} />
      ) : icon ? (
        <SymbolView name={icon} tintColor={foreground} size={18} accessible={false} />
      ) : null}
      <Text
        style={[
          size === "compact" ? type.callout : type.headline,
          { color: foreground, flexShrink: 1, fontWeight: "600", textAlign: "center" },
        ]}
      >
        {label}
      </Text>
    </PressableFeedback>
  );
  if (!glass) return button;
  return (
    <GlassView
      colorScheme={ink.scheme ?? "auto"}
      glassEffectStyle="regular"
      isInteractive={!disabled && !busy}
      tintColor={variant === "filled" && !unavailable ? fill : undefined}
      style={[{ borderCurve: "continuous", borderRadius: radius.full }, style]}
    >
      {button}
    </GlassView>
  );
}

/**
 * Fallback for iOS 18, where a transparent native header still owns its area even when its
 * toolbar items don't render reliably.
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
  searchEnabled?: boolean;
  showSearchButton?: boolean;
  inlineTitle?: boolean;
  /** 0..1, driven by the list's scroll. */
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
                  dynamicTypeRamp="title1"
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

/** H55 */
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

/** Content starts at `insets.top + this + 16`. */
const ANDROID_DETAIL_HEADER_BAR = 60;

export function useAndroidDetailHeaderInset(): number {
  return useAndroidTopInset() + ANDROID_DETAIL_HEADER_BAR + 16;
}

function truncateHeaderTitle(title: string): string {
  // Android's Text ellipsize can wrap before applying the tail ellipsis between two
  // fixed-size icon buttons, so the title is cut deterministically.
  const maxCharacters = 22;
  return title.length > maxCharacters ? `${title.slice(0, maxCharacters - 1)}…` : title;
}

/** The screen sets `headerShown: false` and pads with `useAndroidDetailHeaderInset`. */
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
        dynamicTypeRamp="title2"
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
 * #935: the menu owns the press (Android wraps the trigger in its own Pressable, iOS a SwiftUI
 * Menu hosts it); a Pressable child takes the touch first and the menu never opens.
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

/**
 * H25/H26: native menu triggers are not consistently clickable inside the legacy header's
 * glass surface on Android.
 */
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

/** Use the floating controls instead when the action belongs to a camera or modal surface. */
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
  /**
   * Camera surfaces pass "dark" so the opaque fallback (Android, iOS <26) isn't a white pill over
   * the viewfinder.
   */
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
 * In dark mode the grouped page is black, so the card and field step up a tone or vanish into
 * the dim.
 */
export function useDialogCardColors(): { card: ColorValue; field: ColorValue } {
  const dark = useColorScheme() === "dark";
  return {
    card: dark ? colors.surface : colors.background,
    field: dark ? colors.elevatedSurface : colors.surface,
  };
}

/**
 * Android draws edge-to-edge and these tabs have no native bar, so rows would slide behind the
 * clock.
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

/** The title bar and the tab bar, which cover the ends of a page. */
const BARS_HEIGHT = 148;
const EMPTY_TEXT_WIDTH = 360;

/** The height from where a view starts to the bottom of its page. */
function useRestOfPage(enabled: boolean) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ref = useRef<View>(null);
  const [top, setTop] = useState(0);
  // Measured before the first paint, or the drawing would jump into place.
  useLayoutEffect(() => {
    if (enabled) ref.current?.measure((_x, y) => setTop(y));
  }, [enabled]);
  if (!enabled) return null;
  return {
    ref,
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setTop(nativeEvent.layout.y),
    minHeight: Math.max(0, height - insets.top - insets.bottom - BARS_HEIGHT - top),
  };
}

/**
 * Nothing to show in a list, a card or a page. With `art` it is the page's only content, so it
 * centres itself in the space left under what comes before it: never centre its parent.
 */
export function EmptyState({
  icon,
  art,
  title,
  description,
  action,
  bare = false,
  fill = Boolean(art),
}: {
  icon: SymbolViewProps["name"];
  /** The mascot, for a whole screen or list with nothing in it; `icon` stands in without one. */
  art?: EmptyArtKind;
  title: string;
  description?: string;
  /** The one thing to do from here; always the same button. */
  action?: { label: string; onPress: () => void };
  bare?: boolean;
  /** Off when the parent already gives it the whole page. */
  fill?: boolean;
}) {
  const ink = useInk();
  const rest = useRestOfPage(fill);
  const drawings = emptyArt(art);
  return (
    <View
      ref={rest?.ref}
      onLayout={rest?.onLayout}
      style={{
        alignItems: "center",
        gap: 10,
        justifyContent: "center",
        minHeight: rest?.minHeight,
        paddingHorizontal: 32,
        paddingVertical: rest ? 24 : 52,
      }}
    >
      {art && drawings ? (
        <EmptyArt kind={art} drawings={drawings} onWash={ink.scheme === "dark"} />
      ) : bare ? (
        <SymbolView name={icon} tintColor={ink.secondaryLabel} size={36} accessible={false} />
      ) : (
        <View
          style={{
            alignItems: "center",
            backgroundColor: ink.card,
            borderCurve: "continuous",
            borderRadius: radius.container,
            justifyContent: "center",
            minHeight: 64,
            minWidth: 64,
          }}
        >
          <SymbolView name={icon} tintColor={ink.secondaryLabel} size={30} accessible={false} />
        </View>
      )}
      <Text
        selectable
        accessibilityRole="header"
        dynamicTypeRamp="title3"
        style={{
          color: ink.label,
          fontSize: type.title3.fontSize,
          fontWeight: "700",
          maxWidth: EMPTY_TEXT_WIDTH,
          textAlign: "center",
        }}
      >
        {title}
      </Text>
      {description ? (
        <Text
          selectable
          style={{
            color: ink.secondaryLabel,
            fontSize: type.subhead.fontSize,
            lineHeight: 21,
            maxWidth: EMPTY_TEXT_WIDTH,
            textAlign: "center",
          }}
        >
          {description}
        </Text>
      ) : null}
      {action ? (
        <ActionButton
          label={action.label}
          onPress={action.onPress}
          variant="filled"
          style={{ marginTop: space.sm, paddingHorizontal: space.xxl }}
        />
      ) : null}
    </View>
  );
}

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
  menu?: MenuPopoverItem[];
  onSelect?: (id: string) => void;
  onPress?: () => void;
}) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <ActionButton
          variant="filled"
          size="compact"
          label={label}
          accessibilityState={{ expanded: menu ? visible : undefined }}
          busy={busy}
          disabled={disabled}
          onPress={menu ? open : onPress}
        />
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
