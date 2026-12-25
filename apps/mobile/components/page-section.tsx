import { type Href, Link } from "expo-router";
import { Children, createContext, type ReactNode, useContext } from "react";
import { type ColorValue, Text, View } from "react-native";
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

/** `href` navigates with a zoom into the destination, else `onPress`. */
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
  const ink = useInk();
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
      <View style={{ ...rowShare(!compact), flexShrink: 1, gap: space.hair }}>
        <Text
          numberOfLines={compact ? 1 : 2}
          style={[noTextShadow, compact ? type.subhead : type.body, { color: colors.label }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={compact ? 1 : 2}
            style={[noTextShadow, type.footnote, { color: subtitleColor ?? ink.secondaryLabel }]}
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
