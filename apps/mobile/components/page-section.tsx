import { type Href, Link } from "expo-router";
import { Children, createContext, type ReactNode, useContext } from "react";
import { type ColorValue, Text, View, type ViewStyle } from "react-native";
import { useInk } from "@/components/form-ink";
import { Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { usePressOnce } from "@/lib/use-press-once";
import { CHEVRON_SIZE, colors, MIN_TARGET, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";
import { rowShare } from "@/theme/row-share";

/** #935 */
const ProminentSections = createContext(false);

export const useProminentSections = () => useContext(ProminentSections);

export function ProminentSectionsProvider({ children }: { children: ReactNode }) {
  return <ProminentSections.Provider value>{children}</ProminentSections.Provider>;
}

/** The heading on a content page; over a card it is `Section` / `GroupTitle`. */
export function SectionTitle({
  children,
  count,
  trailing,
}: {
  children: string;
  count?: number;
  trailing?: ReactNode;
}) {
  const prominent = useContext(ProminentSections);
  const ink = useInk();
  const heading = (
    <Text
      accessibilityRole="header"
      dynamicTypeRamp={prominent ? "title2" : "headline"}
      style={[
        noTextShadow,
        prominent ? type.title2 : type.headline,
        { color: prominent ? colors.label : ink.secondaryLabel, flexShrink: 1 },
      ]}
    >
      {count === undefined ? children : `${children} / ${count}`}
    </Text>
  );
  const line = trailing ? <TitleLine trailing={trailing}>{heading}</TitleLine> : heading;
  if (!prominent) return line;
  return (
    <View style={{ gap: space.md }}>
      <Separator inset={0} />
      {line}
    </View>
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
  flush = false,
  children,
}: {
  title?: string;
  trailing?: ReactNode;
  /** The children are rows with a margin and lines of their own: they are pulled out to the page's. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.xs }}>
      {title ? <SectionTitle trailing={trailing}>{title}</SectionTitle> : null}
      {flush ? (
        <View style={{ marginHorizontal: -space.lg }}>{children}</View>
      ) : (
        <RowList>{children}</RowList>
      )}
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
        selectable={selectable && (!titleLines || SELECTABLE_WHEN_CUT)}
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
            selectable={selectable && (!lineLimit || SELECTABLE_WHEN_CUT)}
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
  trailingLabel,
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
  /** What `trailing` says, for the name of a row read as one. */
  trailingLabel?: string;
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
  const label = [title, subtitle, trailingLabel].filter(Boolean).join(", ");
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
      feedback={compact ? "opacity" : "row"}
      flush={!inset}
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
        size={CHEVRON_SIZE}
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
