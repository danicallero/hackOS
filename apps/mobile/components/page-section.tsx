import { type Href, Link } from "expo-router";
import { Children, createContext, type ReactNode, useContext } from "react";
import { type ColorValue, Text, View, type ViewStyle } from "react-native";
import { useInk } from "@/components/form-ink";
import { Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { usePressOnce } from "@/lib/use-press-once";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { rowShare } from "@/theme/row-share";

/** #935 */
const ProminentSections = createContext(false);

export const useProminentSections = () => useContext(ProminentSections);

export function ProminentSectionsProvider({ children }: { children: ReactNode }) {
  return <ProminentSections.Provider value>{children}</ProminentSections.Provider>;
}

/** See `docs/design-mobile.md`. */
export function SectionTitle({
  children,
  color,
  trailing,
}: {
  children: string;
  color?: ColorValue;
  trailing?: ReactNode;
}) {
  const prominent = useContext(ProminentSections);
  const ink = useInk();
  if (prominent)
    return (
      <View style={{ gap: space.md }}>
        <Separator inset={0} />
        <TitleLine trailing={trailing}>
          <Text
            accessibilityRole="header"
            dynamicTypeRamp="title2"
            style={[noTextShadow, type.title2, { color: colors.label }]}
          >
            {children}
          </Text>
        </TitleLine>
      </View>
    );
  return (
    <Text
      accessibilityRole="header"
      style={[noTextShadow, type.headline, { color: color ?? ink.secondaryLabel }]}
    >
      {children}
    </Text>
  );
}

export function RowList({ children, inset = 0 }: { children: ReactNode; inset?: number }) {
  return (
    <View>
      {Children.toArray(children).map((child, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the rows inside
          key={index}
        >
          {index > 0 ? <Separator inset={inset} /> : null}
          {child}
        </View>
      ))}
    </View>
  );
}

export function PageSection({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <SectionTitle trailing={trailing}>{title}</SectionTitle>
      <RowList>{children}</RowList>
    </View>
  );
}

/** The words of a row: its name, the lines under it and whatever else belongs to it. */
export function PageRowText({
  title,
  lines = [],
  titleColor,
  lineColor,
  titleLines,
  lineLimit,
  compact = false,
  selectable = false,
  style,
  children,
}: {
  title: string;
  lines?: (string | null | undefined)[];
  titleColor?: ColorValue;
  lineColor?: ColorValue;
  titleLines?: number;
  lineLimit?: number;
  compact?: boolean;
  selectable?: boolean;
  style?: ViewStyle;
  children?: ReactNode;
}) {
  const ink = useInk();
  return (
    <View style={[{ gap: space.hair, minWidth: 0 }, style]}>
      <Text
        selectable={selectable}
        numberOfLines={titleLines}
        style={[
          noTextShadow,
          compact ? type.subhead : type.body,
          { color: titleColor ?? colors.label },
        ]}
      >
        {title}
      </Text>
      {lines.map((line) =>
        line ? (
          <Text
            key={line}
            selectable={selectable}
            numberOfLines={lineLimit}
            style={[noTextShadow, type.footnote, { color: lineColor ?? ink.secondaryLabel }]}
          >
            {line}
          </Text>
        ) : null,
      )}
      {children}
    </View>
  );
}

/** `href` navigates with a zoom into the destination, else `onPress`. */
export function PageRow({
  leading,
  title,
  subtitle,
  subtitleColor,
  compact = false,
  inset = false,
  selectable = false,
  trailing,
  role = "button",
  href,
  onPress,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string | null;
  subtitleColor?: ColorValue;
  compact?: boolean;
  /** Inside a card, whose edges the row keeps clear of. */
  inset?: boolean;
  selectable?: boolean;
  /** Keeps its own width beside the name; a control here stays reachable on its own. */
  trailing?: ReactNode;
  role?: "button" | "link";
  href?: Href;
  onPress?: () => void;
}) {
  const beginNavigation = usePressOnce();
  const ink = useInk();
  const layout = {
    alignItems: "center",
    flexDirection: "row",
    gap: compact ? space.sm : space.md,
    minHeight: MIN_TARGET,
    paddingHorizontal: inset ? space.lg : 0,
    paddingVertical: compact ? 0 : space.sm,
  } as const;
  const label = [title, subtitle].filter(Boolean).join(", ");
  const text = (
    <PageRowText
      title={title}
      lines={[subtitle]}
      lineColor={subtitleColor}
      titleLines={compact ? 1 : 2}
      lineLimit={compact ? 1 : 2}
      compact={compact}
      selectable={selectable}
      style={trailing ? undefined : { ...rowShare(!compact), flexShrink: 1 }}
    />
  );
  const content = (
    <>
      {leading && href ? (
        <Link.AppleZoom>
          <View collapsable={false}>{leading}</View>
        </Link.AppleZoom>
      ) : (
        leading
      )}
      {trailing ? (
        <TitleLine gap={space.md} style={{ flex: 1 }} trailing={trailing}>
          {text}
        </TitleLine>
      ) : (
        text
      )}
    </>
  );
  // Not a disabled button: that would dim the row.
  if (!href && !onPress)
    return (
      <View accessible={!trailing} accessibilityLabel={label} style={layout}>
        {content}
      </View>
    );
  const row = (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={
        // Link passes its own press in through asChild: the lock wraps whichever it is.
        href
          ? undefined
          : () => {
              if (beginNavigation()) onPress?.();
            }
      }
      style={layout}
    >
      {content}
      <SymbolView
        accessible={false}
        name="chevron.right"
        size={compact ? 12 : 14}
        tintColor={ink.tertiaryLabel}
      />
    </PressableFeedback>
  );
  return href ? (
    <Link
      href={href}
      asChild
      onPress={(event) => {
        if (!beginNavigation()) event.preventDefault();
      }}
    >
      {row}
    </Link>
  ) : (
    row
  );
}
