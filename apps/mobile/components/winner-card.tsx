import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectCover } from "@/components/project-cover";
import { firstPhotoUri } from "@/components/project-ui";
import { GoldFrame, PrizeLine, WinnerBadge, WinnerMedal } from "@/components/winner-medal";
import { useLocale } from "@/lib/i18n";
import { type NativeProject, prizeWords } from "@/lib/projects";
import { colors, radius, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

const WINNER_CARD_WIDTH = 272;
const LARGE_TEXT_WIDTH = 340;
const WINNER_CARD_HEIGHT = 340;
const FRAME = 4;
const BADGE_FOOT = 56;
const STAGGER_MS = 140;
const PLAQUE_MEDAL = 64;

/** Wider with large text, so that a long name keeps its words whole. */
export function useWinnerCardWidth() {
  const { fontScale, width } = useWindowDimensions();
  return isAccessibilityTextSize(fontScale)
    ? Math.min(LARGE_TEXT_WIDTH, width - space.lg * 2)
    : WINNER_CARD_WIDTH;
}

/** H18, H60: a published winner, first thing in the gallery. */
export function WinnerCard({
  project,
  index,
  onOpen,
}: {
  project: NativeProject;
  index: number;
  onOpen: (id: number) => void;
}) {
  const { t } = useLocale();
  const width = useWinnerCardWidth();
  const { won, prizes, entered } = prizeWords(project, t);
  // Large text climbs up the card, and the shade goes with it.
  const shade = isAccessibilityTextSize(useWindowDimensions().fontScale) ? 22 : 40;
  if (!won.length) return null;
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={[project.name, ...prizes, entered].filter(Boolean).join(", ")}
      focusRadius={radius.container}
      onPress={() => onOpen(project.id)}
    >
      <GoldFrame
        width={width}
        height={WINNER_CARD_HEIGHT}
        radius={radius.container}
        thickness={FRAME}
        delay={index * STAGGER_MS}
      >
        <ProjectCover
          name={project.name}
          seed={project.challenges[0]?.title}
          uri={firstPhotoUri(project.files)}
          width={width - FRAME * 2}
          height={WINNER_CARD_HEIGHT - FRAME * 2}
          covered={{
            top: BADGE_FOOT,
            bottom: ((WINNER_CARD_HEIGHT - FRAME * 2) * (100 - shade)) / 100,
          }}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) ${shade}%, rgba(0,0,0,0.62) ${shade + 18}%, rgba(0,0,0,0.82) 100%)`,
              justifyContent: "space-between",
              padding: space.lg,
            },
          ]}
        >
          <WinnerBadge />
          <View style={{ gap: space.xxs }}>
            <Text
              dynamicTypeRamp="title2"
              numberOfLines={2}
              style={[type.title2, { color: colors.onPhoto }]}
            >
              {project.name}
            </Text>
            {won.map(({ challengeId, challengeTitle }) =>
              challengeTitle ? (
                <PrizeLine key={challengeId} color={colors.onPhoto}>
                  {challengeTitle}
                </PrizeLine>
              ) : null,
            )}
            {entered ? (
              <Text numberOfLines={2} style={[type.subhead, { color: colors.onPhoto }]}>
                {entered}
              </Text>
            ) : null}
          </View>
        </View>
      </GoldFrame>
    </PressableFeedback>
  );
}

/** H18, H60: one plaque for each challenge the project won, on its own page. */
export function WinnerPlaques({ project }: { project: NativeProject }) {
  const { t } = useLocale();
  const { won, prizes } = prizeWords(project, t);
  return won.map((win, index) => (
    <View
      key={`${win.challengeId}:${win.rank}`}
      accessible
      accessibilityLabel={prizes[index]}
      style={{
        alignItems: "center",
        backgroundColor: colors.goldSurface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: "row",
        gap: space.lg,
        padding: space.lg,
      }}
    >
      <WinnerMedal size={PLAQUE_MEDAL} />
      <View style={{ flex: 1 }}>
        <Text style={[type.headline, { color: colors.onGoldSurface }]}>{t("projectWinner")}</Text>
        {win.challengeTitle ? (
          <Text dynamicTypeRamp="title2" style={[type.title2, { color: colors.label }]}>
            {win.challengeTitle}
          </Text>
        ) : null}
      </View>
    </View>
  ));
}
