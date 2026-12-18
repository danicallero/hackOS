import { type ReactNode, useState } from "react";
import { type ColorValue, Linking, Text, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { ChallengeRow } from "@/components/challenge-rows";
import { Section, Separator } from "@/components/native-ui";
import {
  PageRow,
  PageSection,
  SectionTitle,
  useProminentSections,
} from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SocialGlyph } from "@/components/social-glyph";
import { SymbolView } from "@/components/symbol";
import { TitledGlassSheet } from "@/components/titled-glass-sheet";
import { type DirectoryEntry, displayUrl, socialLabel } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";

const TARGET = 44;
const CHIP_LIMIT = 4;

const wrap = { flexDirection: "row", flexWrap: "wrap", gap: space.sm } as const;
const chip = {
  alignItems: "center",
  backgroundColor: colors.surface,
  borderRadius: radius.full,
  paddingHorizontal: space.md,
  paddingVertical: space.xs,
} as const;

/** Over a person's wash: translucent, so the tint shows through the tags. */
const prominentChip = {
  alignItems: "center",
  backgroundColor: colors.glassCard,
  borderCurve: "continuous",
  borderRadius: radius.full,
  flexDirection: "row",
  minHeight: 34,
  paddingHorizontal: 14,
  paddingVertical: 6,
} as const;

/**
 * Everything that opens from a profile's identity (the reader's own actions, CV, networks) as one
 * row of equal round buttons under the name.
 */
export function IdentityButtons({
  links,
  cv,
  bare = false,
  trailing,
}: {
  links: DirectoryEntry["socials"];
  cv?: { busy: boolean; onPress: () => void };
  /** Bare glyphs from the leading edge, without round fills: a person's page (#935). */
  bare?: boolean;
  /** The reader's own actions on this person, anchored at the row's end (#935). */
  trailing?: ReactNode;
}) {
  const { t } = useLocale();
  if (links.length === 0 && !cv && !trailing) return null;
  const tint = bare ? colors.secondaryLabel : colors.label;
  const Item = bare ? BareAction : RoundAction;
  const items = (
    <>
      {cv ? (
        <Item label={t("directoryCv")} busy={cv.busy} onPress={cv.onPress}>
          <CvGlyph color={tint} />
        </Item>
      ) : null}
      {links.map((link) => (
        <Item
          key={`${link.kind}-${link.url}`}
          role="link"
          label={`${socialLabel(link, t)}, ${displayUrl(link.url)}`}
          busy={false}
          onPress={() => void Linking.openURL(link.url)}
        >
          <SocialGlyph kind={link.kind} size={22} color={tint as string} />
        </Item>
      ))}
    </>
  );
  if (bare)
    return (
      <View
        style={{ alignItems: "center", alignSelf: "stretch", flexDirection: "row", gap: space.sm }}
      >
        {/* The glyphs' own 44pt targets pad them: the first one starts at the text's edge. */}
        <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", marginLeft: -11 }}>
          {items}
        </View>
        {trailing ? <View style={{ flexDirection: "row", gap: space.sm }}>{trailing}</View> : null}
      </View>
    );
  return (
    <View
      style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md, justifyContent: "center" }}
    >
      {items}
    </View>
  );
}

/**
 * The reader's own actions on a person (favourite, note) as one capsule of icon segments, parted
 * by a hairline, so they read as a single control at the end of the glyph row (#935).
 */
export function ActionCapsule({
  actions,
}: {
  actions: {
    key: string;
    label: string;
    selected?: boolean;
    busy: boolean;
    onPress: () => void;
    icon: ReactNode;
  }[];
}) {
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.glassCard,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        height: 38,
        overflow: "hidden",
      }}
    >
      {actions.map((action, index) => (
        <View key={action.key} style={{ alignItems: "center", flexDirection: "row" }}>
          {index > 0 ? (
            <View style={{ backgroundColor: colors.separator, height: 18, width: 1 }} />
          ) : null}
          <PressableFeedback
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityState={{
              busy: action.busy,
              disabled: action.busy,
              selected: action.selected,
            }}
            disabled={action.busy}
            feedback="opacity"
            hitSlop={{ bottom: 3, top: 3 }}
            onPress={action.onPress}
            style={{ alignItems: "center", height: 38, justifyContent: "center", width: 46 }}
          >
            {action.busy ? <AppActivityIndicator color={colors.label} /> : action.icon}
          </PressableFeedback>
        </View>
      ))}
    </View>
  );
}

/** The letters themselves, drawn at the networks' glyph size and stroke, not a page icon. */
function CvGlyph({ color }: { color: ColorValue }) {
  return (
    <Text
      accessible={false}
      allowFontScaling={false}
      style={{ ...type.headline, color, letterSpacing: 0.5 }}
    >
      CV
    </Text>
  );
}

function BareAction({
  role = "button",
  label,
  busy,
  onPress,
  children,
}: {
  role?: "button" | "link";
  label: string;
  busy: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <PressableFeedback
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      feedback="opacity"
      onPress={onPress}
      style={{
        alignItems: "center",
        height: MIN_TARGET,
        justifyContent: "center",
        width: MIN_TARGET,
      }}
    >
      {busy ? <AppActivityIndicator color={colors.secondaryLabel} /> : children}
    </PressableFeedback>
  );
}

/** A round control of a content page's header: networks, CV, favourite, note. */
export function RoundAction({
  role = "button",
  label,
  selected,
  busy,
  onPress,
  children,
}: {
  role?: "button" | "link";
  label: string;
  selected?: boolean;
  busy: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <PressableFeedback
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy, selected }}
      disabled={busy}
      feedback="opacity"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: colors.surface,
        borderRadius: radius.full,
        height: MIN_TARGET,
        justifyContent: "center",
        width: MIN_TARGET,
      }}
    >
      {busy ? <AppActivityIndicator color={colors.accent} /> : children}
    </PressableFeedback>
  );
}

/** Short facts as small tags inside one card; one that opens something is pressable. */
export function Chips({
  title,
  items,
}: {
  title: string;
  items: { key: string; label: string; onPress?: () => void }[];
}) {
  const { t } = useLocale();
  const prominent = useProminentSections();
  const [all, setAll] = useState(false);
  // One tag over the limit shows itself: "+1" would take the same room. A person's page shows
  // every tag: they are its point, and a sheet of plain rows lost their shape (#935).
  const shown = prominent || items.length <= CHIP_LIMIT + 1 ? items : items.slice(0, CHIP_LIMIT);
  const tagStyle = prominent ? prominentChip : chip;
  const hidden = items.length - shown.length;
  const tag = (item: (typeof items)[number]) => {
    const { onPress } = item;
    const label = (
      <Text style={{ ...type.subhead, color: colors.label, fontWeight: prominent ? "500" : "400" }}>
        {item.label}
      </Text>
    );
    return onPress ? (
      <PressableFeedback
        key={item.key}
        feedback="opacity"
        accessibilityRole="link"
        accessibilityLabel={item.label}
        focusRadius={radius.full}
        hitSlop={space.sm}
        onPress={onPress}
        style={tagStyle}
      >
        {label}
      </PressableFeedback>
    ) : (
      <View key={item.key} style={tagStyle}>
        {label}
      </View>
    );
  };
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{title}</SectionTitle>
      <View style={wrap}>
        {shown.map((item) => tag(item))}
        {hidden > 0 ? (
          <PressableFeedback
            feedback="opacity"
            accessibilityRole="button"
            accessibilityLabel={`${title}, +${hidden}`}
            focusRadius={radius.full}
            hitSlop={space.sm}
            onPress={() => setAll(true)}
            style={{ paddingHorizontal: space.sm, paddingVertical: space.xs }}
          >
            <Text style={{ ...type.subhead, color: colors.accent, fontWeight: "600" }}>
              {t("profileMoreCount", { count: String(hidden) })}
            </Text>
          </PressableFeedback>
        ) : null}
      </View>
      {all ? (
        <TitledGlassSheet title={title} onClose={() => setAll(false)}>
          <Section>
            {items.map((item, index) => (
              <View key={item.key}>
                {index > 0 ? <Separator inset={space.lg} /> : null}
                {item.onPress ? (
                  <EntryRow
                    label={item.label}
                    onPress={() => {
                      setAll(false);
                      item.onPress?.();
                    }}
                  />
                ) : (
                  <Text
                    style={{
                      ...type.body,
                      color: colors.label,
                      paddingHorizontal: space.lg,
                      paddingVertical: space.md,
                    }}
                  >
                    {item.label}
                  </Text>
                )}
              </View>
            ))}
          </Section>
        </TitledGlassSheet>
      ) : null}
    </View>
  );
}

/** A named thing inside a titled section that opens its own page. */
export function EntryRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: space.md,
        minHeight: 52,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
      }}
    >
      <Text style={{ ...type.body, color: colors.label, flex: 1 }}>{label}</Text>
      <SymbolView
        accessible={false}
        name="chevron.right"
        size={13}
        tintColor={colors.tertiaryLabel}
      />
    </PressableFeedback>
  );
}

/** Projects, each followed by the challenges it is in. */
export function ProjectList({
  title,
  projects,
}: {
  title: string;
  projects: {
    id: number;
    name: string;
    onPress: () => void;
    challenges: {
      id: number;
      name: string;
      company?: { name: string; logoUrl: string | null } | null;
      onPress: () => void;
    }[];
  }[];
}) {
  return (
    <PageSection title={title}>
      {projects.map((project) => (
        <View key={project.id} style={{ paddingVertical: space.xs }}>
          <PageRow role="link" title={project.name} onPress={project.onPress} />
          {project.challenges.map((challenge) => (
            <ChallengeRow
              key={challenge.id}
              compact
              name={challenge.name}
              company={challenge.company}
              onPress={challenge.onPress}
            />
          ))}
        </View>
      ))}
    </PageSection>
  );
}

/** A rare, risky action at the foot of a page: text only, so it never competes. */
export function QuietAction({
  label,
  onPress,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ alignItems: "center", justifyContent: "center", minHeight: TARGET }}
    >
      <Text style={{ ...type.subhead, color: colors.destructive }}>{label}</Text>
    </PressableFeedback>
  );
}
