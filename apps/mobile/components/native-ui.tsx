import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type ColorValue,
  Dimensions,
  type GestureResponderEvent,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  type StyleProp,
  StyleSheet,
  Switch,
  type SwitchProps,
  Text,
  type TextInputProps,
  type TextStyle,
  useColorScheme,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { MenuPopover, type MenuPopoverItem, useMenuPopover } from "@/components/app-menu";
import { Breathing } from "@/components/breathing";
import { EmptyArt } from "@/components/empty-art";
import { type Ink, switchOffTrack, useInk } from "@/components/form-ink";
import { GlassIconButton } from "@/components/glass-icon-button";
import { GlassView } from "@/components/glass-view";
import { InkTextInput, type InkTextInputRef } from "@/components/ink-text-input";
import { IosSwitch } from "@/components/ios-switch";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SearchField } from "@/components/search-field";
import { SkeletonBar } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import type { EmptyArtKind } from "@/lib/brand-artwork";
import { type HapticIntent, withSystemHaptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { useAndroidTopInset } from "@/lib/use-android-top-inset";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import {
  CHEVRON_SIZE,
  CONTROL_INSET,
  colors,
  type FillToken,
  isAccessibilityTextSize,
  MIN_TARGET,
  ROW_MIN_HEIGHT,
  radius,
  space,
  type,
} from "@/theme";
import { rowShare } from "@/theme/row-share";
import { zIndex } from "@/theme/tokens";

/** The name over a group. `trailing` is the control that acts on that group. */
export function GroupTitle({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const ink = useInk();
  const heading = (
    <Text
      selectable
      accessibilityRole="header"
      style={{
        ...type.headline,
        color: ink.secondaryLabel,
        flexShrink: 1,
        paddingHorizontal: trailing ? 0 : space.lg,
      }}
    >
      {title}
    </Text>
  );
  if (!trailing) return heading;
  return (
    <View
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        justifyContent: "space-between",
        minHeight: MIN_TARGET,
        paddingLeft: space.lg,
      }}
    >
      {heading}
      {trailing}
    </View>
  );
}

export function Section({
  title,
  footer,
  highlighted,
  grow = false,
  children,
}: {
  title?: string;
  footer?: string;
  /** For a card that can ask for attention: its edge is reserved, so it never moves. */
  highlighted?: boolean;
  /** As tall as the column it stands in. */
  grow?: boolean;
  children: ReactNode;
}) {
  const ink = useInk();
  const flexGrow = grow ? 1 : undefined;
  return (
    <View style={{ flexGrow, gap: space.sm }}>
      {title ? <GroupTitle title={title} /> : null}
      <View
        style={{
          backgroundColor: ink.card,
          borderCurve: "continuous",
          borderColor: highlighted ? colors.accent : colors.transparent,
          borderRadius: radius.container,
          borderWidth: highlighted === undefined ? 0 : 2,
          flexGrow,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
      {footer ? <SectionFooter>{footer}</SectionFooter> : null}
    </View>
  );
}

/** The note under a group of rows, on the margin of their text. */
export function SectionFooter({
  children,
  color,
  testID,
}: {
  children: string;
  color?: ColorValue;
  testID?: string;
}) {
  const ink = useInk();
  return (
    <Text
      selectable
      testID={testID}
      style={{
        ...type.footnote,
        color: color ?? ink.secondaryLabel,
        paddingHorizontal: space.lg,
      }}
    >
      {children}
    </Text>
  );
}

export const ROW_ICON_SIZE = 30;
export const ROW_ICON_INSET = space.lg + ROW_ICON_SIZE + space.md;

export function RowIcon({
  name,
  fill = "accentFill",
}: {
  name: SymbolViewProps["name"];
  fill?: FillToken;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        alignItems: "center",
        backgroundColor: colors[fill],
        borderCurve: "continuous",
        borderRadius: radius.chip - space.hair,
        height: ROW_ICON_SIZE,
        justifyContent: "center",
        width: ROW_ICON_SIZE,
      }}
    >
      <SymbolView accessible={false} name={name} size={17} tintColor={colors.onBadge} />
    </View>
  );
}

export const ROW_SYMBOL_SIZE = 20;
export const ROW_SYMBOL_INSET = space.lg + ROW_SYMBOL_SIZE + space.md;

interface RowGlyph {
  /** On its tile, in a list of places to go. */
  icon?: SymbolViewProps["name"];
  iconFill?: FillToken;
  /** Bare, beside what a form or a list of facts holds. */
  symbol?: SymbolViewProps["name"];
  symbolColor?: ColorValue;
  /** A logo or a brand mark. */
  leading?: ReactNode;
}

function RowSymbol({ name, color }: { name: SymbolViewProps["name"]; color?: ColorValue }) {
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", width: ROW_SYMBOL_SIZE }}>
      <SymbolView
        accessible={false}
        name={name}
        size={ROW_SYMBOL_SIZE}
        tintColor={color ?? ink.secondaryLabel}
      />
    </View>
  );
}

function rowGlyph({ icon, iconFill, symbol, symbolColor, leading }: RowGlyph) {
  if (leading) return leading;
  if (symbol) return <RowSymbol name={symbol} color={symbolColor} />;
  return icon ? <RowIcon name={icon} fill={iconFill} /> : null;
}

/** What iOS 26 leaves on each side of a floating sheet. */
const SHEET_MARGIN = 8;

/**
 * iOS shrinks a floating sheet to fit between its margins, and a line of one pixel that lands
 * between two is not drawn. Growing it back by the same share, and a hair more, keeps it on one
 * pixel in the sheet and changes nothing outside.
 */
function sheetGrowth() {
  const { width, height } = Dimensions.get("screen");
  const across = Math.min(width, height);
  return (across / (across - 2 * SHEET_MARGIN)) * 1.001;
}

/** Read as it renders: a foldable changes its screen. */
export function hairline(direction: "horizontal" | "vertical" = "horizontal"): ViewStyle {
  const horizontal = direction === "horizontal";
  const size = { [horizontal ? "height" : "width"]: StyleSheet.hairlineWidth };
  if (Platform.OS !== "ios") return size;
  const growth = sheetGrowth();
  return { ...size, transform: [horizontal ? { scaleY: growth } : { scaleX: growth }] };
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
        ...hairline(),
        backgroundColor: ink.separator,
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
const CENTERED: ViewStyle = { alignSelf: "center" };

/** Android draws UIKit's switch (`IosSwitch`) instead of Material's. Use this, not RN's Switch. */
export function AppSwitch({ style, onValueChange, ...rest }: SwitchProps) {
  const ink = useInk();
  const styled = { ...rest, style: [CENTERED, style] };
  // UIKit draws the off track from the system appearance, which a dark wash must not change.
  if (Platform.OS !== "android") {
    const props = {
      ...styled,
      onValueChange: (value: boolean) => withSystemHaptic(() => void onValueChange?.(value)),
    };
    return ink.scheme === "dark" ? (
      <Switch ios_backgroundColor={switchOffTrack(ink)} {...props} />
    ) : (
      <Switch {...props} />
    );
  }
  return <IosSwitch {...styled} onValueChange={onValueChange} />;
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
      size={CHEVRON_SIZE}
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
        ...hairline("vertical"),
        alignSelf: "stretch",
        backgroundColor: ink.separator,
        marginVertical: space.md,
      }}
    />
  );
}

/** The most of the row a value may take; past it, it ellipsizes instead of squeezing the label. */
const VALUE_SHARE = 0.6;

/** `menu` wraps the trigger in the menu; `onPress` makes the label side open a page of its own. */
export function MenuRow({
  label,
  detail,
  value,
  icon,
  symbol,
  busy = false,
  accessibilityLabel,
  onPress,
  menu,
}: {
  label: string;
  detail?: string;
  value: string;
  icon?: SymbolViewProps["name"];
  symbol?: SymbolViewProps["name"];
  /** The choice is being saved: the menu's options cannot be picked meanwhile. */
  busy?: boolean;
  accessibilityLabel?: string;
  onPress?: () => void;
  menu: (trigger: ReactElement) => ReactNode;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const [rowWidth, setRowWidth] = useState(0);
  const text = (
    <>
      {rowGlyph({ icon, symbol })}
      <RowText label={label} detail={detail} />
    </>
  );
  const trigger = (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${value}`}
      accessibilityState={{ busy, disabled: busy }}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.xxs,
        justifyContent: "flex-end",
        // A SwiftUI menu sizes its trigger by the content alone, blind to the row's own limit.
        maxWidth: stacked || !rowWidth ? undefined : (rowWidth - 2 * space.lg) * VALUE_SHARE,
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
        size={CHEVRON_SIZE}
        weight="medium"
        tintColor={ink.secondaryLabel}
      />
    </View>
  );
  return (
    <View
      onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
      style={[
        ROW_STYLE,
        stacked
          ? { alignItems: "stretch", flexDirection: "column", gap: 0, paddingVertical: space.xs }
          : null,
      ]}
    >
      {onPress ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityLabel={detail ? `${label}, ${detail}` : label}
          accessibilityRole="button"
          onPress={onPress}
          style={{ alignSelf: "stretch", flexDirection: "row", ...rowShare(!stacked) }}
        >
          {text}
          <Disclosure />
        </PressableFeedback>
      ) : stacked ? (
        <View style={{ alignItems: "center", flexDirection: "row", gap: space.md }}>{text}</View>
      ) : (
        text
      )}
      {onPress && !stacked ? <RowDivider /> : null}
      <View
        style={
          stacked
            ? { alignItems: "flex-start" }
            : { alignItems: "flex-end", flexShrink: 1, maxWidth: `${VALUE_SHARE * 100}%` }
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
  ...glyph
}: RowGlyph & {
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
      {rowGlyph(glyph)}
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
        value={value}
      />
    </View>
  );
}

/**
 * A label and its value. With `onPress` it opens something, so the value is a preview kept on one
 * line beside the label; without it this is the only place to read it, and it wraps.
 */
export function InfoRow({
  label,
  value = "",
  detail,
  accessoryIcon,
  accessoryColor,
  accessoryLabel,
  valueStyle,
  loading = false,
  onPress,
  external = false,
  expanded,
  chevron = true,
  destructive = false,
  disabled = false,
  flush = false,
  ...glyph
}: RowGlyph & {
  label: string;
  value?: string;
  detail?: string;
  loading?: boolean;
  accessoryIcon?: SymbolViewProps["name"];
  accessoryColor?: SymbolViewProps["tintColor"];
  /** Only when the icon means more than a disclosure chevron, which stays hidden from VoiceOver. */
  accessoryLabel?: string;
  valueStyle?: TextStyle;
  onPress?: () => void;
  /** Leaves the app, so it is a link with its own mark. */
  external?: boolean;
  /** Set on a row that opens what is under it. */
  expanded?: boolean;
  /** Off on a row whose press acts in place. */
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** On a content page, whose column already has its margins. */
  flush?: boolean;
}) {
  // At accessibility text sizes the value moves under its label, as in
  // UIKit's value cells: side by side, a fixed-width label squeezed the value
  // to a letter per line.
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const ink = useInk();
  const discloses = onPress && chevron && !destructive;
  const accessory = accessoryIcon ?? (discloses ? rowAccessory(external, expanded) : undefined);
  const preview = Boolean(onPress && value) && !stacked;
  const labelColor = destructive ? ink.destructive : disabled ? ink.tertiaryLabel : ink.label;
  const row = (
    <View style={[ROW_STYLE, { paddingVertical: space.row }, flush && { paddingHorizontal: 0 }]}>
      {rowGlyph({
        ...glyph,
        ...(destructive && { iconFill: "destructiveFill", symbolColor: ink.destructive }),
      })}
      <View style={{ flex: 1, gap: space.hair }}>
        <View
          style={
            stacked
              ? { gap: space.hair }
              : {
                  alignItems: "center",
                  columnGap: space.md,
                  flexDirection: "row",
                  flexWrap: preview ? "nowrap" : "wrap",
                  justifyContent: "space-between",
                  rowGap: space.hair,
                }
          }
        >
          <Text
            selectable={!onPress}
            style={{
              color: labelColor,
              flexShrink: preview ? 0 : 1,
              fontSize: type.body.fontSize,
            }}
          >
            {label}
          </Text>
          {loading ? (
            <SkeletonBar width={72} height={type.body.fontSize} />
          ) : value ? (
            <Text
              selectable={!onPress && (!preview || SELECTABLE_WHEN_CUT)}
              numberOfLines={preview ? 1 : undefined}
              style={[
                {
                  color: ink.secondaryLabel,
                  flexShrink: stacked ? undefined : 1,
                  fontSize: type.body.fontSize,
                },
                preview ? { ...rowShare(true), textAlign: "right" } : null,
                valueStyle,
              ]}
            >
              {value}
            </Text>
          ) : null}
        </View>
        {detail ? (
          <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>{detail}</Text>
        ) : null}
      </View>
      {accessory ? (
        <SymbolView
          name={accessory}
          tintColor={
            accessoryColor ??
            (accessory.startsWith("chevron") ? ink.tertiaryLabel : ink.secondaryLabel)
          }
          size={accessoryColor ? 18 : CHEVRON_SIZE}
          weight="semibold"
          accessibilityLabel={accessoryLabel}
        />
      ) : null}
    </View>
  );
  if (!onPress) return row;
  return (
    <PressableFeedback
      feedback="row"
      flush={flush}
      accessibilityLabel={[label, detail, value].filter(Boolean).join(", ")}
      accessibilityRole={external ? "link" : "button"}
      accessibilityState={
        expanded === undefined && !disabled
          ? undefined
          : { disabled: disabled || undefined, expanded }
      }
      disabled={disabled}
      onPress={onPress}
    >
      {row}
    </PressableFeedback>
  );
}

function rowAccessory(external: boolean, expanded?: boolean): SymbolViewProps["name"] {
  if (expanded !== undefined) return expanded ? "chevron.up" : "chevron.down";
  return external ? "arrow.up.right" : "chevron.right";
}

/** A value being written or chosen, under the name that stays once it is filled in. */
export function FieldRow({
  label,
  note,
  hint,
  error,
  symbol,
  symbolColor,
  children,
}: {
  label: string;
  /** Beside the label: that it is required, or the state of what is written. */
  note?: string;
  hint?: string;
  error?: string | null;
  symbol?: SymbolViewProps["name"];
  symbolColor?: ColorValue;
  children: ReactNode;
}) {
  const ink = useInk();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: space.md,
        minHeight: ROW_MIN_HEIGHT,
        paddingHorizontal: space.lg,
        paddingVertical: space.row,
      }}
    >
      {symbol ? <RowSymbol name={symbol} color={error ? ink.destructive : symbolColor} /> : null}
      <View style={{ flex: 1, gap: space.xxs }}>
        <TitleLine
          align="flex-start"
          trailing={
            note ? (
              <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>{note}</Text>
            ) : null
          }
        >
          <Text style={{ ...type.footnote, color: ink.secondaryLabel, fontWeight: "600" }}>
            {label}
          </Text>
        </TitleLine>
        {children}
        {hint ? <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>{hint}</Text> : null}
        {error ? (
          <Text
            selectable
            accessibilityRole="alert"
            style={{ ...type.footnote, color: ink.destructive }}
          >
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The text input of a `FieldRow`: no box of its own, the row is its frame. */
export function FieldInput({
  style,
  startsAtOneLine = false,
  ...props
}: TextInputProps & {
  ref?: Ref<InkTextInputRef>;
  /** For text that wraps but is usually short, where the room of an entry area would stay empty. */
  startsAtOneLine?: boolean;
}) {
  const ink = useInk();
  return (
    <InkTextInput
      {...props}
      style={[
        {
          color: ink.label,
          fontSize: type.body.fontSize,
          minHeight: props.multiline && !startsAtOneLine ? MIN_TARGET * 2 : MIN_TARGET - space.md,
          padding: 0,
          textAlignVertical: props.multiline ? "top" : "center",
        },
        style,
      ]}
    />
  );
}

export function StatusPill({
  children,
  tone = "neutral",
  icon,
  pulse = false,
  style,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "destructive";
  icon?: SymbolViewProps["name"];
  /** The icon breathes: only for a state that asks the reader to move now. */
  pulse?: boolean;
  /**
   * `alignSelf` defaults to "flex-start" so the pill doesn't stretch in a parent that stretches its
   * children. Pass "center" inside an `alignItems: "center"` row, or the pill drifts to the top.
   */
  style?: ViewStyle;
}) {
  const palette = {
    neutral: { background: colors.elevatedSurface, foreground: colors.onElevatedSurface },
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
          paddingVertical: space.xxs,
        },
        style,
      ]}
    >
      {icon ? (
        <Breathing active={pulse}>
          <SymbolView name={icon} tintColor={palette.foreground} size={12} accessible={false} />
        </Breathing>
      ) : null}
      <Text
        style={{ color: palette.foreground, fontSize: type.caption.fontSize, fontWeight: "700" }}
      >
        {children}
      </Text>
    </View>
  );
}

export const ACTION_HEIGHT = 50;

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
  if (variant === "quiet") {
    return {
      fill: onWash ? colors.onBackdropCard : colors.quietAction,
      foreground: destructive ? ink.destructive : ink.label,
    };
  }
  return { fill: undefined, foreground: destructive ? ink.destructive : ink.action };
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
  maxFontSizeMultiplier,
  style,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; expanded?: boolean };
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  busy?: boolean;
  destructive?: boolean;
  variant?: ActionVariant;
  /** `compact` sits in a row or a bar. */
  size?: "regular" | "compact";
  glass?: boolean;
  icon?: SymbolViewProps["name"];
  haptic?: HapticIntent | false;
  /** Only in a bar, which cannot grow with the text. */
  maxFontSizeMultiplier?: number;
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
        maxFontSizeMultiplier={maxFontSizeMultiplier}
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

/** Between Back, or what stands in its place, and the title of a bar we draw or of Android's own. */
export const BACK_TITLE_GAP = space.md;

/** The search field of a bar we draw, in the place of its buttons. */
export function HeaderSearchRow({
  cancelLabel,
  onChange,
  onClose,
  placeholder,
  value,
}: {
  cancelLabel: string;
  onChange: (text: string) => void;
  onClose: () => void;
  placeholder: string;
  value: string;
}) {
  // #1997: Android leaves the keyboard up when the field it was typing in is taken away.
  const close = () => {
    Keyboard.dismiss();
    onClose();
  };
  return (
    <View style={{ alignItems: "center", flex: 1, flexDirection: "row", gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <SearchField autoFocus onChange={onChange} placeholder={placeholder} value={value} />
      </View>
      <ActionButton size="compact" label={cancelLabel} haptic={false} onPress={close} />
    </View>
  );
}

export function LegacyBackButton({ onPress }: { onPress: () => void }) {
  const { t } = useLocale();
  return <GlassIconButton accessibilityLabel={t("back")} icon="chevron.left" onPress={onPress} />;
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
  const ink = useInk();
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
        tintColor={tintColor ?? ink.label}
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
  active,
  items,
  onSelect,
  children,
  closeOnSelect = true,
}: {
  accessibilityLabel: string;
  /** Read as "selected": some filter is on. */
  active: boolean;
  items: MenuPopoverItem[];
  onSelect: (id: string) => void;
  children: ReactNode;
  closeOnSelect?: boolean;
}) {
  const { trigger, visible, anchor, open, close } = useMenuPopover();

  return (
    <>
      <View ref={trigger} collapsable={false} style={{ flex: 1 }}>
        <PressableFeedback
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          accessibilityState={{ expanded: visible, selected: active }}
          onPress={open}
          style={{ alignItems: "center", flex: 1, justifyContent: "center" }}
        >
          {children}
        </PressableFeedback>
      </View>
      <MenuPopover
        align="right"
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

/** Placed in a corner of a sheet or a viewer, concentric with it. */
export function FloatingGlassButton({
  top,
  side = "left",
  ...button
}: ComponentProps<typeof GlassIconButton> & { top: number; side?: "left" | "right" }) {
  const inset = useSideInsets();
  return (
    <GlassIconButton
      {...button}
      style={{
        position: "absolute",
        top,
        zIndex: zIndex.viewerControl,
        ...(side === "left"
          ? { left: CONTROL_INSET + inset.left }
          : { right: CONTROL_INSET + inset.right }),
      }}
    />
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
        paddingVertical: rest ? space.xxl : space.xxxl,
      }}
    >
      <EmptyArt
        kind={art}
        fallback={
          bare ? (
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
          )
        }
      />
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
            lineHeight: type.subhead.lineHeight,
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
