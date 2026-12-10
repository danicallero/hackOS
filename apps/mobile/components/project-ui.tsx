import type { ReactNode } from "react";
import { type ColorValue, Pressable, StyleSheet, Text, View } from "react-native";
import { ActivityBackdrop, ActivityHero, washSurface } from "@/components/activity-hero";
import { ImageBackdrop } from "@/components/ambient-hero";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { Logo } from "@/components/company-logo";
import { type Ink, PAGE_INK, useInk } from "@/components/form-ink";
import { GlassView } from "@/components/glass-view";
import { SectionTitle } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectCover } from "@/components/project-cover";
import { SideBleed } from "@/components/side-bleed";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import type { ProjectFile, StateTone } from "@/lib/projects";
import { pickProjectFace } from "@/lib/projects";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

/**
 * Inset-grouped list row in the Settings/Mail mould: title, optional
 * secondary lines beneath it, a trailing value and a disclosure chevron.
 * Heights grow with Dynamic Type; nothing here has a fixed height.
 */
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
  /** A custom mark in place of the symbol (a network glyph). */
  leading?: ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
  chevron?: boolean;
  disabled?: boolean;
  /** A destructive command row (Delete Event in Calendar): red title, no chevron. */
  destructive?: boolean;
}) {
  const ink = useInk();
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
          tintColor={destructive ? colors.destructive : colors.accent}
          size={22}
          accessible={false}
        />
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ alignItems: "baseline", flexDirection: "row", gap: 12 }}>
          {/* As Settings: the label keeps its line, a long value truncates beside it. */}
          <Text
            numberOfLines={value ? 1 : undefined}
            style={[
              type.body,
              { color: destructive ? colors.destructive : ink.label },
              value ? { flexShrink: 0 } : { flex: 1 },
            ]}
          >
            {title}
          </Text>
          {value ? (
            <Text
              numberOfLines={1}
              style={[type.subhead, { color: ink.secondaryLabel, flex: 1, textAlign: "right" }]}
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

/** A form row: small caption above a borderless native input, as in Reminders or Contacts. */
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
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
        <Text
          style={{
            color: ink.secondaryLabel,
            flexShrink: 1,
            fontSize: type.footnote.fontSize,
            fontWeight: "600",
          }}
        >
          {label}
        </Text>
        {required ? (
          <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>
            {required}
          </Text>
        ) : null}
      </View>
      {children}
      {hint ? (
        <Text style={{ color: ink.secondaryLabel, fontSize: type.footnote.fontSize }}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** Trailing text button inside a row (Reminders "Add", Mail "Send"). */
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
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ justifyContent: "center", minHeight: MIN_TARGET, paddingHorizontal: space.xxs }}
    >
      <Text style={[type.headline, { color: destructive ? colors.destructive : colors.accent }]}>
        {label}
      </Text>
    </PressableFeedback>
  );
}

/**
 * Liquid Glass capsule button. `prominent` tints the glass with the accent for
 * the one primary action on a screen; the rest stay neutral glass.
 */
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
          gap: 8,
          justifyContent: "center",
          minHeight: 52,
          paddingHorizontal: 20,
        }}
      >
        {busy ? (
          <AppActivityIndicator color={prominent ? colors.primaryActionText : colors.accent} />
        ) : null}
        <Text
          style={{
            color: prominent ? colors.primaryActionText : colors.accent,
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

/** Round header button of the sheets (close, confirm, add), as in Photos. */
export function CircleButton({
  icon,
  label,
  onPress,
  disabled = false,
  prominent = false,
  filled = false,
  size = 44,
}: {
  icon: "xmark" | "checkmark" | "plus" | "hand.raised" | "gearshape";
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** The confirm button turns accent blue once it can act, as in Photos. */
  prominent?: boolean;
  /** A quiet filled circle (the add button). */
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

/** Cards and tiles on a tinted project page let its colour through. */
export const WASH_INK: Ink = {
  ...PAGE_INK,
  secondaryLabel: colors.label,
  card: washSurface ?? colors.surface,
  row: washSurface ?? colors.surface,
};

/** The first photo of a project: its colours tint the page of an opened detail or sheet. */
export function firstPhotoUri(files?: ProjectFile[]) {
  const first = files?.find((file) => file.mimeType.startsWith("image/"));
  return first ? (first.thumbnailUrl ?? first.url) : null;
}

/**
 * Without a photo the page takes the toned mesh of the activity categories, dimmed so text keeps
 * its contrast: green once submitted, blue otherwise. `test/ui/project-contrast.test.ts` holds it.
 */
export function projectMeshType(tone: StateTone | undefined) {
  return tone === "success" ? "games" : "talk";
}
export const PROJECT_MESH_STRENGTH = 0.75;

/** The page wash of an opened project screen or sheet. */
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

/** The mesh at the top of a project without a photo, running under the status bar. */
export function ProjectMeshHero({ tone }: { tone?: StateTone }) {
  const dark = useColorScheme() === "dark";
  return (
    <View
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
    default:
      return colors.tertiaryLabel;
  }
}

/** The text twin of `toneColor`: darker in light mode so a state label stays readable on the page. */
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
    default:
      return colors.secondaryLabel;
  }
}

export const TONE_SURFACE: Record<StateTone, { background: ColorValue; ink: ColorValue }> = {
  neutral: { background: colors.surface, ink: colors.label },
  success: { background: colors.successSurface, ink: colors.onSuccessSurface },
  warning: { background: colors.warningSurface, ink: colors.onWarningSurface },
  accent: { background: colors.accentSurface, ink: colors.onAccentSurface },
  destructive: { background: colors.destructiveSurface, ink: colors.onDestructiveSurface },
};

/**
 * A state as a coloured dot beside normal-contrast text, so adjacent states stay distinguishable.
 * `capsule` tints the whole label for a state of the thing itself (draft, submitted, winner).
 */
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
  /** A state that asks something of the reader now: primary ink, semibold. */
  strong?: boolean;
}) {
  if (capsule) {
    const surface = TONE_SURFACE[tone];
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

/**
 * A quiet, locked state beside the status line: a translucent capsule with a hairline and muted
 * secondary ink, so it belongs to the page's wash instead of sitting on it. Android has no
 * translucency over the wash, so it takes the opaque surface.
 */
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

/** "Primary / secondary": the group's name, then what qualifies it in grey. */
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

/** A titled stretch of a project page: secondary title, a hairline, plain rows, no card. */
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

/** One of the equal actions under a page's title: icon above label; the primary one is solid. */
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
  /** A custom mark in place of the symbol (a network glyph). */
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

/** Side of the tile that leads a project row. */
export const PROJECT_TILE = 72;

/** A picture with its state as a small capsule centred on its bottom edge. */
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

/**
 * A state on a picture's edge: a soft tint over an opaque ground, state-coloured semibold text,
 * and a ring in the page colour that cuts it out of the picture. Labels are one short word.
 */
export function ThumbBadge({ label, tone }: { label: string; tone: StateTone }) {
  const surface = TONE_SURFACE[tone];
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
          <Text style={[type.caption, { color: surface.ink, fontWeight: "600" }]}>{label}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The project's face as a rounded square: its own image, else its first sponsor's logo, else a
 * name-seeded mesh (`pickProjectFace`). Fixed here so every list shows the same one.
 */
export function ProjectThumb({
  name,
  challengeTitle,
  files,
  sponsor,
  size = PROJECT_TILE,
  badge,
}: {
  name: string;
  challengeTitle?: string;
  files?: ProjectFile[];
  /** The company of the project's first challenge. */
  sponsor?: { logoUrl: string | null; logoNegativeUrl?: string | null } | null;
  size?: number;
  badge?: { label: string; tone: StateTone };
}) {
  const dark = useColorScheme() === "dark";
  const uri = firstPhotoUri(files);
  const face = pickProjectFace(uri, sponsor?.logoUrl);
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
  /** Colours the symbol and text; a segment without one is quiet secondary text. */
  tone?: StateTone;
  /** Gives up its width first when the line is too long. */
  shrinks?: boolean;
}

/** One meta line of symbol-led segments; the shrinking one truncates, the rest keep their text. */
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

/** One quiet line: an outline symbol and secondary text, cut with an ellipsis rather than wrapped. */
function QuietLine({ icon, text }: { icon: SymbolViewProps["name"]; text: string }) {
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}>
      <SymbolView name={icon} size={18} tintColor={ink.secondaryLabel} accessible={false} />
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[type.subhead, { color: ink.secondaryLabel, flex: 1 }]}
      >
        {text}
      </Text>
    </View>
  );
}

/** Several symbol-led entries on one line; the last ones give way first, each ending in an ellipsis. */
function QuietEntries({ entries }: { entries: { icon: SymbolViewProps["name"]; text: string }[] }) {
  const ink = useInk();
  return (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs, overflow: "hidden" }}>
      {entries.map((entry, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: entries repeat the same text across queues
          key={index}
          style={{
            alignItems: "center",
            flexDirection: "row",
            flexShrink: index === 0 ? 0 : 1,
            gap: space.xs,
          }}
        >
          <SymbolView
            name={entry.icon}
            size={18}
            tintColor={ink.secondaryLabel}
            accessible={false}
          />
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[type.subhead, { color: ink.secondaryLabel, flexShrink: 1 }]}
          >
            {index < entries.length - 1 ? `${entry.text},` : entry.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * A project in a list: a leading picture, its name, then quiet lines for its challenges and its
 * queue state, top-aligned with the picture.
 */
export function ProjectRow({
  name,
  leading,
  meta = [],
  titleLines = 1,
  status,
  subtitle,
  onPress,
}: {
  name: string;
  leading?: ReactNode;
  /** Every challenge name, comma-separated; a trophy line under the name. */
  subtitle?: string;
  meta?: MetaSegment[];
  /** One symbol-led entry per queue, comma-separated on a single line. */
  status?: { icon: SymbolViewProps["name"]; text: string }[];
  /** A name written by a person (a help request) may run to two lines instead of one. */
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
        subtitle,
        ...meta.map((segment) => segment.text),
        ...(status ?? []).map((entry) => entry.text),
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
        {subtitle ? <QuietLine icon="trophy" text={subtitle} /> : null}
        {meta.length ? <MetaSegments segments={meta} /> : null}
        {status?.length ? <QuietEntries entries={status} /> : null}
      </View>
    </PressableFeedback>
  );
}

/** Placeholder rows with a project row's geometry (thumb and three lines), so loading never shifts the list. */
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

/** Overlapped member avatars with a "+N" and a one-line names caption. */
export function TeamStack({
  members,
}: {
  members: { userId: number; name: string | null; photoUrl?: string | null }[];
}) {
  const shown = members.slice(0, 4);
  const extra = members.length - shown.length;
  const names = members.map((member) => member.name?.split(" ")[0] ?? "?").join(", ");
  return (
    <View
      accessible
      accessibilityLabel={names}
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
      {extra > 0 ? (
        <Text style={[type.footnote, { color: colors.secondaryLabel }]}>+{extra}</Text>
      ) : null}
      <Text
        numberOfLines={1}
        style={[type.footnote, { color: colors.secondaryLabel, flexShrink: 1 }]}
      >
        {names}
      </Text>
    </View>
  );
}
