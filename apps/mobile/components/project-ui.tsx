import { type ReactNode, useMemo } from "react";
import {
  type ColorValue,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { ActivityBackdrop, ActivityHero, washSurface } from "@/components/activity-hero";
import { ImageBackdrop } from "@/components/ambient-hero";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { Logo } from "@/components/company-logo";
import { type Ink, InkContext, PAGE_INK, useInk } from "@/components/form-ink";
import { GlassView } from "@/components/glass-view";
import { SectionTitle } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectCover } from "@/components/project-cover";
import { QueuePlaceLine } from "@/components/queue-place";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { useColorScheme } from "@/components/useColorScheme";
import { MetalFrame, WinnerMedal } from "@/components/winner-medal";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import type { ProjectFile, QueuePlace, StateTone } from "@/lib/projects";
import { pickProjectFace } from "@/lib/projects";
import { colors, isAccessibilityTextSize, MIN_TARGET, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

/** Heights grow with Dynamic Type. */
export function NavRow({
  title,
  lines = [],
  value,
  icon,
  leading,
  onPress,
  accessibilityLabel,
  chevron = true,
  disabled = false,
  destructive = false,
}: {
  title: string;
  lines?: string[];
  value?: string;
  icon?: SymbolViewProps["name"];
  leading?: ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
  chevron?: boolean;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const ink = useInk();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, ...lines, value].filter(Boolean).join(", ")}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 56,
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: space.lg,
        paddingVertical: space.row,
      }}
    >
      {leading ?? null}
      {icon && !leading ? (
        <SymbolView
          name={icon}
          tintColor={destructive ? ink.destructive : ink.action}
          size={22}
          accessible={false}
        />
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <View
          style={
            stacked
              ? { gap: space.hair }
              : { alignItems: "baseline", flexDirection: "row", gap: 12 }
          }
        >
          {/* As Settings: the label keeps its line, a long value truncates beside it. */}
          <Text
            numberOfLines={value && !stacked ? 1 : undefined}
            style={[
              type.body,
              { color: destructive ? ink.destructive : ink.label },
              stacked ? null : value ? { flexShrink: 0 } : { flex: 1 },
            ]}
          >
            {title}
          </Text>
          {value ? (
            <Text
              numberOfLines={stacked ? undefined : 1}
              style={[
                type.subhead,
                { color: ink.secondaryLabel },
                stacked ? null : { flex: 1, textAlign: "right" },
              ]}
            >
              {value}
            </Text>
          ) : null}
        </View>
        {lines.map((line) => (
          <Text key={line} style={[type.compact, { color: ink.secondaryLabel }]}>
            {line}
          </Text>
        ))}
      </View>
      {chevron && !destructive ? (
        <SymbolView
          name="chevron.right"
          tintColor={ink.tertiaryLabel}
          size={12}
          weight="semibold"
          accessible={false}
        />
      ) : null}
    </PressableFeedback>
  );
}

export function FieldRow({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: string;
  hint?: string;
  children: ReactNode;
}) {
  const ink = useInk();
  return (
    <View style={{ gap: 4, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10 }}>
      <TitleLine
        align="flex-start"
        trailing={
          required ? (
            <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
              {required}
            </Text>
          ) : null
        }
      >
        <Text
          style={{
            color: ink.secondaryLabel,
            fontSize: type.footnote.fontSize,
            fontWeight: "600",
          }}
        >
          {label}
        </Text>
      </TitleLine>
      {children}
      {hint ? (
        <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function RowButton({
  label,
  onPress,
  disabled = false,
  destructive = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const ink = useInk();
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ justifyContent: "center", minHeight: MIN_TARGET, paddingHorizontal: space.xxs }}
    >
      <Text style={[type.headline, { color: destructive ? ink.destructive : ink.action }]}>
        {label}
      </Text>
    </PressableFeedback>
  );
}

/** `prominent` is for the screen's one primary action. */
export function GlassButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  prominent = false,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  prominent?: boolean;
  style?: object;
}) {
  const inactive = disabled || busy;
  return (
    <GlassView
      colorScheme="auto"
      glassEffectStyle="regular"
      isInteractive={!inactive}
      tintColor={prominent ? colors.accent : undefined}
      style={[
        { borderCurve: "continuous", borderRadius: radius.full, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: inactive, busy }}
        disabled={inactive}
        onPress={onPress}
        style={{
          alignItems: "center",
          flexDirection: "row",
          flexGrow: 1,
          gap: 8,
          justifyContent: "center",
          minHeight: 52,
          paddingHorizontal: 20,
        }}
      >
        {busy ? (
          <AppActivityIndicator
            color={prominent ? colors.primaryActionText : colors.interactiveText}
          />
        ) : null}
        <Text
          style={{
            color: prominent ? colors.primaryActionText : colors.interactiveText,
            fontSize: type.body.fontSize,
            fontWeight: "600",
          }}
        >
          {label}
        </Text>
      </Pressable>
    </GlassView>
  );
}

export function CircleButton({
  icon,
  label,
  onPress,
  disabled = false,
  prominent = false,
  filled = false,
  size = 44,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  prominent?: boolean;
  filled?: boolean;
  size?: number;
}) {
  const active = prominent && !disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={{
        alignItems: "center",
        // H55: Android bars have no glass platter behind their items, so the circle is drawn.
        // On Android `elevatedSurface` is the page's own color, so the circle would not show.
        backgroundColor: active
          ? colors.accent
          : process.env.EXPO_OS === "android"
            ? colors.surface
            : filled
              ? colors.elevatedSurface
              : undefined,
        borderRadius: size / 2,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      <SymbolView
        name={icon}
        tintColor={
          active ? colors.primaryActionText : disabled ? colors.tertiaryLabel : colors.label
        }
        size={size > 36 ? 19 : 16}
        weight="semibold"
        accessible={false}
      />
    </Pressable>
  );
}

export function WashInk({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the colours resolve per scheme, so the ink is rebuilt when it changes.
  const ink = useMemo<Ink>(() => {
    const card = washSurface ?? colors.surface;
    return { ...PAGE_INK, secondaryLabel: colors.label, card, row: card };
  }, [scheme]);
  return <InkContext.Provider value={ink}>{children}</InkContext.Provider>;
}

export function firstPhotoUri(files?: ProjectFile[]) {
  const first = files?.find((file) => file.mimeType.startsWith("image/"));
  return first ? (first.thumbnailUrl ?? first.url) : null;
}

/** `test/ui/project-contrast.test.ts` holds its text contrast. */
export function projectMeshType(tone: StateTone | undefined) {
  if (tone === "gold") return "ceremony";
  return tone === "success" ? "games" : "talk";
}
export const PROJECT_MESH_STRENGTH = 0.75;

export function ProjectBackdrop({ uri = null, tone }: { uri?: string | null; tone?: StateTone }) {
  const dark = useColorScheme() === "dark";
  return (
    <SideBleed reach="window">
      {uri ? (
        <ImageBackdrop uri={uri} dark={dark} fallback={NO_PHOTO_TINT} />
      ) : (
        <View style={{ flex: 1, opacity: PROJECT_MESH_STRENGTH }}>
          <ActivityBackdrop dark={dark} type={projectMeshType(tone)} />
        </View>
      )}
    </SideBleed>
  );
}

export function ProjectMeshHero({ tone }: { tone?: StateTone }) {
  const dark = useColorScheme() === "dark";
  return (
    <View
      testID="project-hero"
      pointerEvents="none"
      style={{
        left: 0,
        opacity: 0.6 * PROJECT_MESH_STRENGTH,
        position: "absolute",
        right: 0,
        top: 0,
      }}
    >
      <ActivityHero dark={dark} showSymbol={false} type={projectMeshType(tone)} />
    </View>
  );
}

function toneColor(tone: StateTone) {
  switch (tone) {
    case "success":
      return colors.success;
    case "warning":
      return colors.warning;
    case "accent":
      return colors.accent;
    case "destructive":
      return colors.destructive;
    case "gold":
      return colors.gold;
    default:
      return colors.tertiaryLabel;
  }
}

/** Darker than `toneColor` in light mode so the label stays readable. */
function toneTextColor(tone: StateTone) {
  switch (tone) {
    case "success":
      return colors.successText;
    case "warning":
      return colors.warningText;
    case "accent":
      return colors.interactiveText;
    case "destructive":
      return colors.destructiveText;
    case "gold":
      return colors.onGoldSurface;
    default:
      return colors.secondaryLabel;
  }
}

export function toneSurface(tone: StateTone): { background: ColorValue; ink: ColorValue } {
  switch (tone) {
    case "success":
      return { background: colors.successSurface, ink: colors.onSuccessSurface };
    case "warning":
      return { background: colors.warningSurface, ink: colors.onWarningSurface };
    case "accent":
      return { background: colors.accentSurface, ink: colors.onAccentSurface };
    case "destructive":
      return { background: colors.destructiveSurface, ink: colors.onDestructiveSurface };
    case "gold":
      return { background: colors.goldSurface, ink: colors.onGoldSurface };
    default:
      return { background: colors.surface, ink: colors.label };
  }
}

export function StateMark({
  label,
  tone,
  size = "footnote",
  capsule = false,
  strong = false,
}: {
  label: string;
  tone: StateTone;
  size?: "footnote" | "subhead";
  capsule?: boolean;
  strong?: boolean;
}) {
  if (capsule) {
    const surface = toneSurface(tone);
    return (
      <View
        style={{
          alignSelf: "flex-start",
          backgroundColor: surface.background,
          borderCurve: "continuous",
          borderColor: colors.background,
          borderRadius: radius.full,
          borderWidth: 2,
          flexDirection: "row",
          gap: space.xs,
          paddingHorizontal: space.sm,
          paddingVertical: space.hair,
        }}
      >
        <Text numberOfLines={1} style={[type.caption, { color: surface.ink, fontWeight: "600" }]}>
          {label}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
      <View
        accessible={false}
        style={{
          backgroundColor: toneColor(tone),
          borderRadius: radius.full,
          height: 8,
          width: 8,
        }}
      />
      <Text
        numberOfLines={1}
        style={[
          type[size],
          {
            color: strong ? colors.label : colors.secondaryLabel,
            flexShrink: 1,
            fontWeight: strong ? "600" : type[size].fontWeight,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

/** Android has no translucency over the wash, so it takes the opaque surface. */
export function LockedMark({ label, showLock = true }: { label: string; showLock?: boolean }) {
  return (
    <View
      style={{
        alignItems: "center",
        alignSelf: "center",
        backgroundColor: process.env.EXPO_OS === "android" ? colors.surface : colors.hover,
        borderColor: colors.separator,
        borderCurve: "continuous",
        borderRadius: radius.full,
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: "row",
        gap: space.xs,
        paddingHorizontal: space.sm,
        paddingVertical: space.xxs,
      }}
    >
      {showLock ? (
        <SymbolView
          name="lock.fill"
          size={12}
          tintColor={colors.secondaryLabel}
          accessible={false}
        />
      ) : null}
      <Text numberOfLines={1} style={[type.footnote, { color: colors.secondaryLabel }]}>
        {label}
      </Text>
    </View>
  );
}

export function GroupHeader({ primary, secondary }: { primary: string; secondary?: string }) {
  const ink = useInk();
  return (
    <Text accessibilityRole="header" style={[type.headline, { color: ink.label }]}>
      {primary}
      {secondary ? (
        <Text style={{ color: ink.secondaryLabel, fontWeight: "400" }}>{` / ${secondary}`}</Text>
      ) : null}
    </Text>
  );
}

export function OpenSection({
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
    <View style={{ gap: space.xs }}>
      {title ? (
        <View style={{ gap: space.xs }}>
          <SectionTitle color={ink.secondaryLabel}>{title}</SectionTitle>
          <View style={{ backgroundColor: ink.separator, height: 0.5 }} />
        </View>
      ) : null}
      {/* Rows pad themselves by one margin; pulling them out by it puts their text on the page margin with the title. */}
      <View style={{ marginHorizontal: -space.lg }}>{children}</View>
      {footer ? <Text style={[type.footnote, { color: ink.secondaryLabel }]}>{footer}</Text> : null}
    </View>
  );
}

export function ActionTile({
  icon,
  leading,
  label,
  accessibilityLabel,
  primary = false,
  disabled = false,
  busy = false,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  leading?: ReactNode;
  label: string;
  accessibilityLabel?: string;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const inactive = disabled || busy;
  const foreground = primary ? colors.background : colors.label;
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: primary ? colors.label : (washSurface ?? colors.surface),
        borderCurve: "continuous",
        borderRadius: radius.container,
        flex: 1,
        gap: space.xs,
        justifyContent: "center",
        minHeight: 72,
        opacity: disabled ? 0.45 : 1,
        paddingHorizontal: space.sm,
        paddingVertical: space.md,
      }}
    >
      {busy ? (
        <AppActivityIndicator color={foreground} />
      ) : (
        (leading ?? <SymbolView name={icon} size={22} tintColor={foreground} accessible={false} />)
      )}
      <Text numberOfLines={1} style={[type.footnote, { color: foreground, fontWeight: "600" }]}>
        {label}
      </Text>
    </PressableFeedback>
  );
}

export function ActionTiles({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", gap: space.sm }}>{children}</View>;
}

export const PROJECT_TILE = 72;

export function Badged({
  badge,
  size,
  children,
}: {
  badge?: { label: string; tone: StateTone };
  size: number;
  children: ReactNode;
}) {
  return (
    // The capsule straddles the picture's bottom edge, about 40% over it; the margin keeps the row's hairline clear.
    <View style={{ height: size, marginBottom: badge ? THUMB_BADGE_DROP : 0, width: size }}>
      {children}
      {badge ? (
        <View
          pointerEvents="none"
          style={{
            alignItems: "center",
            bottom: -THUMB_BADGE_DROP,
            left: -space.xxxl,
            position: "absolute",
            right: -space.xxxl,
          }}
        >
          <ThumbBadge label={badge.label} tone={badge.tone} />
        </View>
      ) : null}
    </View>
  );
}

const THUMB_BADGE_DROP = 16;
const BADGE_RING = 3;

/** Labels are one short word. */
export function ThumbBadge({ label, tone }: { label: string; tone: StateTone }) {
  const surface = toneSurface(tone);
  return (
    <View
      style={{
        backgroundColor: colors.background,
        borderRadius: radius.full,
        padding: BADGE_RING,
      }}
    >
      <View
        style={{
          backgroundColor: colors.background,
          borderRadius: radius.full,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            backgroundColor: surface.background,
            paddingHorizontal: space.sm,
            paddingVertical: space.xxs,
          }}
        >
          <Text
            maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
            style={[type.caption, { color: surface.ink, fontWeight: "600" }]}
          >
            {label}
          </Text>
        </View>
      </View>
    </View>
  );
}

const WIN_FRAME = 3;
const WIN_MEDAL = 32;
const WIN_MEDAL_DROP = 6;

/** Fixed by `pickProjectFace` so every list shows the same face. */
export function ProjectThumb({
  name,
  challengeTitle,
  files,
  sponsor,
  size = PROJECT_TILE,
  badge,
  winRank,
}: {
  name: string;
  challengeTitle?: string;
  files?: ProjectFile[];
  sponsor?: { logoUrl: string | null; logoNegativeUrl?: string | null } | null;
  size?: number;
  badge?: { label: string; tone: StateTone };
  /** H60: a winner wears its medal instead of a capsule. */
  winRank?: number;
}) {
  const dark = useColorScheme() === "dark";
  const uri = firstPhotoUri(files);
  const face = pickProjectFace(uri, sponsor?.logoUrl);
  if (winRank !== undefined) {
    const inner = size - WIN_FRAME * 2;
    return (
      <View style={{ height: size, marginBottom: WIN_MEDAL_DROP, width: size }}>
        <MetalFrame
          rank={winRank}
          width={size}
          height={size}
          radius={radius.control}
          thickness={WIN_FRAME}
        >
          {face === "logo" && sponsor ? (
            <Logo profile={sponsor} dark={dark} muted={false} size={inner} flat />
          ) : (
            <ProjectCover name={name} seed={challengeTitle ?? name} uri={uri} width={inner} />
          )}
        </MetalFrame>
        <View
          pointerEvents="none"
          style={{ bottom: -WIN_MEDAL_DROP, position: "absolute", right: -WIN_MEDAL_DROP }}
        >
          <WinnerMedal rank={winRank} size={WIN_MEDAL} />
        </View>
      </View>
    );
  }
  return (
    <Badged badge={badge} size={size}>
      {face === "logo" && sponsor ? (
        <View style={{ height: size, width: size }}>
          <Logo profile={sponsor} dark={dark} muted={false} size={size} flat />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderColor: colors.separator,
                borderCurve: "continuous",
                borderRadius: radius.control,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          />
        </View>
      ) : (
        <ProjectCover name={name} seed={challengeTitle ?? name} uri={uri} width={size} />
      )}
    </Badged>
  );
}

export interface MetaSegment {
  icon: SymbolViewProps["name"];
  text: string;
  tone?: StateTone;
  /** Gives up its width first. */
  shrinks?: boolean;
}

function MetaSegments({ segments }: { segments: MetaSegment[] }) {
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.md }}>
      {segments.map((segment) => (
        <View
          key={segment.text}
          style={{
            alignItems: "center",
            flexDirection: "row",
            flexShrink: segment.shrinks ? 1 : 0,
            gap: space.xxs,
          }}
        >
          <SymbolView
            name={segment.icon}
            size={12}
            tintColor={segment.tone ? toneColor(segment.tone) : ink.tertiaryLabel}
            accessible={false}
          />
          <Text
            numberOfLines={1}
            style={[
              type.footnote,
              {
                color: segment.tone ? toneTextColor(segment.tone) : ink.secondaryLabel,
                flexShrink: 1,
              },
            ]}
          >
            {segment.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

function QuietLine({
  icon,
  text,
  tone,
}: {
  icon: SymbolViewProps["name"];
  text: string;
  tone?: StateTone;
}) {
  const ink = useInk();
  const color = tone ? toneTextColor(tone) : ink.secondaryLabel;
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
      <SymbolView name={icon} size={18} tintColor={color} accessible={false} />
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[type.subhead, { color, flex: 1, fontWeight: tone ? "600" : "400" }]}
      >
        {text}
      </Text>
    </View>
  );
}

export function ProjectRow({
  name,
  leading,
  meta = [],
  titleLines = 1,
  queues = [],
  subtitle,
  subtitleTone,
  label,
  onPress,
}: {
  name: string;
  leading?: ReactNode;
  subtitle?: string;
  meta?: MetaSegment[];
  queues?: { id: number; title: string; label: string; place: QueuePlace }[];
  /** Said, not drawn: what the picture shows. */
  label?: string;
  /** Gold for a prize won (H60). */
  subtitleTone?: StateTone;
  /** A name written by a person may run to two lines. */
  titleLines?: number;
  onPress: () => void;
}) {
  const ink = useInk();
  const projectAnatomy = subtitle !== undefined || (leading !== undefined && meta.length === 0);
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        label,
        subtitle,
        ...meta.map((segment) => segment.text),
        ...queues.map((queue) => `${queue.title}, ${queue.label}`),
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={{
        alignItems: projectAnatomy ? "flex-start" : "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 56,
        paddingVertical: space.md,
      }}
    >
      {leading}
      <View style={{ flex: 1, flexShrink: 1, gap: projectAnatomy ? space.xs : space.xxs }}>
        <Text numberOfLines={titleLines} style={[type.headline, { color: ink.label }]}>
          {name}
        </Text>
        {queues.map((queue) => (
          <QueuePlaceLine key={queue.id} place={queue.place} title={queue.title} />
        ))}
        {subtitle ? <QuietLine icon="trophy" text={subtitle} tone={subtitleTone} /> : null}
        {meta.length ? <MetaSegments segments={meta} /> : null}
      </View>
    </PressableFeedback>
  );
}

/** Same geometry as a project row, so loading never shifts the list. */
export function ProjectRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <SkeletonGroup testID="project-rows-skeleton">
      <View>
        {Array.from({ length: rows }, (_, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={index}
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.md,
              paddingVertical: space.md,
            }}
          >
            <View
              style={{
                borderRadius: radius.control,
                height: PROJECT_TILE,
                overflow: "hidden",
                width: PROJECT_TILE,
              }}
            >
              <SkeletonBar width={PROJECT_TILE} height={PROJECT_TILE} />
            </View>
            <View style={{ flex: 1, gap: space.xs }}>
              <SkeletonBar width="60%" height={type.headline.fontSize} />
              <SkeletonBar width="85%" />
              <SkeletonBar width="40%" />
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

export function TeamStack({
  members,
}: {
  members: { userId: number; name: string | null; photoUrl?: string | null }[];
}) {
  const shown = members.slice(0, 4);
  const extra = members.length - shown.length;
  const namesOf = (people: typeof members) =>
    people.map((member) => member.name?.split(" ")[0] ?? "?").join(", ");
  return (
    <View
      accessible
      accessibilityLabel={namesOf(members)}
      style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}
    >
      <View style={{ flexDirection: "row" }}>
        {shown.map((member, index) => (
          <View
            key={member.userId}
            style={{
              borderColor: colors.background,
              borderRadius: radius.full,
              borderWidth: 2,
              marginLeft: index > 0 ? -space.sm : 0,
            }}
          >
            <PersonAvatar
              userId={member.userId}
              size={28}
              name={member.name ?? "?"}
              uri={member.photoUrl ?? null}
            />
          </View>
        ))}
      </View>
      <Text style={[type.footnote, { color: colors.secondaryLabel, flexShrink: 1 }]}>
        {extra > 0 ? `${namesOf(shown)} +${extra}` : namesOf(shown)}
      </Text>
    </View>
  );
}
