import { type Href, Link } from "expo-router";
import { Children, createContext, type ReactNode, useContext } from "react";
import { type ColorValue, Text, View } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { usePressOnce } from "@/lib/use-press-once";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

/**
 * A person's page leads each section with a larger title over a hairline, so a long, varied
 * profile reads as clear chapters on its wash (#935).
 */
const ProminentSections = createContext(false);

export const useProminentSections = () => useContext(ProminentSections);

export function ProminentSectionsProvider({ children }: { children: ReactNode }) {
  return <ProminentSections.Provider value>{children}</ProminentSections.Provider>;
}

/** The section heading of activity, person and company pages (`docs/design-mobile.md`). */
export function SectionTitle({
  children,
  color = colors.secondaryLabel,
  trailing,
}: {
  children: string;
  color?: ColorValue;
  /** A quiet fact of the whole section, at the title's end (a helper's presence). */
  trailing?: ReactNode;
}) {
  const prominent = useContext(ProminentSections);
  if (prominent)
    return (
      <View style={{ gap: space.md }}>
        <View style={{ backgroundColor: colors.separator, height: 0.5 }} />
        <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
          <Text
            accessibilityRole="header"
            style={[noTextShadow, type.title2, { color: colors.label, flexShrink: 1 }]}
          >
            {children}
          </Text>
          {trailing ? <View style={{ marginLeft: "auto" }}>{trailing}</View> : null}
        </View>
      </View>
    );
  return (
    <Text accessibilityRole="header" style={[noTextShadow, type.headline, { color }]}>
      {children}
    </Text>
  );
}

/** Rows parted by hairlines. */
export function RowList({ children, inset = 0 }: { children: ReactNode; inset?: number }) {
  return (
    <View>
      {Children.toArray(children).map((child, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the rows inside
          key={index}
        >
          {index > 0 ? (
            <View style={{ backgroundColor: colors.separator, height: 0.5, marginLeft: inset }} />
          ) : null}
          {child}
        </View>
      ))}
    </View>
  );
}

/** A titled stretch of the page, without a card. */
export function PageSection({
  title,
  trailing,
  children,
}: {
  title: string;
  /** Beside the title, at its end (the reader's actions on a person's About). */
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

/**
 * The one row of those pages: a picture when there is one, a title, a line under it, a chevron.
 * With `href` it navigates and the picture zooms into the destination; otherwise it calls
 * `onPress`. `compact` is a line belonging to what is above it.
 */
export function PageRow({
  leading,
  title,
  subtitle,
  subtitleColor,
  compact = false,
  role = "button",
  href,
  onPress,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string | null;
  subtitleColor?: ColorValue;
  compact?: boolean;
  role?: "button" | "link";
  href?: Href;
  onPress?: () => void;
}) {
  const beginNavigation = usePressOnce();
  const layout = {
    alignItems: "center",
    flexDirection: "row",
    gap: compact ? space.sm : space.md,
    minHeight: MIN_TARGET,
    paddingVertical: compact ? 0 : space.sm,
  } as const;
  const label = [title, subtitle].filter(Boolean).join(", ");
  const content = (
    <>
      {leading && href ? (
        <Link.AppleZoom>
          <View collapsable={false}>{leading}</View>
        </Link.AppleZoom>
      ) : (
        leading
      )}
      <View style={{ flex: compact ? undefined : 1, flexShrink: 1, gap: space.hair }}>
        <Text
          numberOfLines={compact ? 1 : 2}
          style={[noTextShadow, compact ? type.subhead : type.body, { color: colors.label }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={compact ? 1 : 2}
            style={[noTextShadow, type.footnote, { color: subtitleColor ?? colors.secondaryLabel }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );
  // Not a disabled button: that would dim the row.
  if (!href && !onPress)
    return (
      <View accessible accessibilityLabel={label} style={layout}>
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
        tintColor={colors.tertiaryLabel}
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
