import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectCover } from "@/components/project-cover";
import { firstPhotoUri } from "@/components/project-ui";
import { MetalFrame, WinnerMedal } from "@/components/winner-medal";
import { useLocale } from "@/lib/i18n";
import { bestWin, type NativeProject } from "@/lib/projects";
import { colors, radius, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

export const WINNER_CARD_WIDTH = 272;
const WINNER_CARD_HEIGHT = 340;
const FRAME = 4;
const MEDAL = 72;
const STAGGER_MS = 140;
const PLAQUE_MEDAL = 64;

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
  const win = bestWin(project);
  // Large text climbs up the card, and the shade goes with it.
  const shade = isAccessibilityTextSize(useWindowDimensions().fontScale) ? 22 : 52;
  if (!win) return null;
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={[
        project.name,
        t("projectWinner"),
        t("projectWinnerPlace", { rank: String(win.rank) }),
        win.challengeTitle,
      ]
        .filter(Boolean)
        .join(", ")}
      focusRadius={radius.container}
      onPress={() => onOpen(project.id)}
    >
      <MetalFrame
        rank={win.rank}
        width={WINNER_CARD_WIDTH}
        height={WINNER_CARD_HEIGHT}
        radius={radius.container}
        thickness={FRAME}
        delay={index * STAGGER_MS}
      >
        <ProjectCover
          name={project.name}
          seed={project.challenges[0]?.title}
          uri={firstPhotoUri(project.files)}
          width={WINNER_CARD_WIDTH - FRAME * 2}
          height={WINNER_CARD_HEIGHT - FRAME * 2}
          covered={((WINNER_CARD_HEIGHT - FRAME * 2) * (100 - shade)) / 100}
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
          <WinnerMedal rank={win.rank} size={MEDAL} />
          <View style={{ gap: space.xxs }}>
            <Text
              dynamicTypeRamp="title2"
              numberOfLines={2}
              style={[type.title2, { color: colors.onPhoto }]}
            >
              {project.name}
            </Text>
            {win.challengeTitle ? (
              <Text numberOfLines={2} style={[type.subhead, { color: colors.onPhoto }]}>
                {win.challengeTitle}
              </Text>
            ) : null}
          </View>
        </View>
      </MetalFrame>
    </PressableFeedback>
  );
}

/** H18, H60: each prize on the project's own page, best place first. */
export function WinnerPlaques({ winners = [] }: { winners?: NativeProject["winners"] }) {
  const { t } = useLocale();
  return [...winners]
    .sort((a, b) => a.rank - b.rank)
    .map((win) => {
      const place = t("projectWinnerPlace", { rank: String(win.rank) });
      return (
        <View
          key={`${win.challengeId}:${win.rank}`}
          accessible
          accessibilityLabel={[t("projectWinner"), place, win.challengeTitle]
            .filter(Boolean)
            .join(", ")}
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
          <WinnerMedal rank={win.rank} size={PLAQUE_MEDAL} />
          <View style={{ flex: 1, flexShrink: 1, gap: space.hair }}>
            <Text style={[type.subhead, { color: colors.onGoldSurface, fontWeight: "600" }]}>
              {place}
            </Text>
            <Text dynamicTypeRamp="title2" style={[type.title2, { color: colors.label }]}>
              {win.challengeTitle ?? t("projectWinner")}
            </Text>
          </View>
        </View>
      );
    });
}
