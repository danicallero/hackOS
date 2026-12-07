import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { ChallengeRow } from "@/components/challenge-rows";
import { Section, Separator } from "@/components/native-ui";
import { PageRow, PageSection, SectionTitle } from "@/components/page-section";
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

/**
 * Everything that opens from a profile's identity (CV, networks) as one row of equal round
 * buttons under the name.
 */
export function IdentityButtons({
  links,
  cv,
}: {
  links: DirectoryEntry["socials"];
  cv?: { busy: boolean; onPress: () => void };
}) {
  const { t } = useLocale();
  if (links.length === 0 && !cv) return null;
  const circle = {
    alignItems: "center" as const,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    height: TARGET,
    justifyContent: "center" as const,
    width: TARGET,
  };
  return (
    <View
      style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md, justifyContent: "center" }}
    >
      {cv ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={t("directoryCv")}
          accessibilityState={{ busy: cv.busy, disabled: cv.busy }}
          disabled={cv.busy}
          focusRadius={radius.full}
          onPress={cv.onPress}
          style={circle}
        >
          {cv.busy ? (
            <AppActivityIndicator color={colors.accent} />
          ) : (
            <SymbolView accessible={false} name="doc.text" size={20} tintColor={colors.label} />
          )}
        </PressableFeedback>
      ) : null}
      {links.map((link) => (
        <PressableFeedback
          key={`${link.kind}-${link.url}`}
          feedback="opacity"
          accessibilityRole="link"
          accessibilityLabel={`${socialLabel(link, t)}, ${displayUrl(link.url)}`}
          focusRadius={radius.full}
          onPress={() => void Linking.openURL(link.url)}
          style={circle}
        >
          <SocialGlyph kind={link.kind} size={20} color={colors.label as string} />
        </PressableFeedback>
      ))}
    </View>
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
  const [all, setAll] = useState(false);
  // One tag over the limit shows itself: "+1" would take the same room.
  const shown = items.length > CHIP_LIMIT + 1 ? items.slice(0, CHIP_LIMIT) : items;
  const hidden = items.length - shown.length;
  const tag = (item: (typeof items)[number]) => {
    const { onPress } = item;
    const label = <Text style={{ ...type.subhead, color: colors.label }}>{item.label}</Text>;
    return onPress ? (
      <PressableFeedback
        key={item.key}
        feedback="opacity"
        accessibilityRole="link"
        accessibilityLabel={item.label}
        focusRadius={radius.full}
        hitSlop={space.sm}
        onPress={onPress}
        style={chip}
      >
        {label}
      </PressableFeedback>
    ) : (
      <View key={item.key} style={chip}>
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
