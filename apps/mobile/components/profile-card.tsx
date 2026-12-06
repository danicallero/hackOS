import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { type LayoutChangeEvent, Linking, Text, TextInput, View } from "react-native";
import { Section, Separator } from "@/components/native-ui";
import { DetailRow, VisibilityToggle } from "@/components/profile-parts";
import { RevealView } from "@/components/skeleton";
import { SOCIAL_TILE_SIZE, SocialTile } from "@/components/social-glyph";
import { type DirectoryEntry, displayUrl, socialLabel } from "@/lib/directory";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { colors, type } from "@/theme";

const ROW_ICON_INSET = 52;
/** Link rows lead with a network tile, wider than a symbol. */
const LINK_ROW_INSET = 16 + SOCIAL_TILE_SIZE + 16;

/** Singular and plural row labels per project kind. */
const PROJECT_KINDS: { kind: "project"; one: MessageKey; many: MessageKey }[] = [
  { kind: "project", one: "directoryProject", many: "directoryProjects" },
];

export type ProfileCardData = Pick<
  DirectoryEntry,
  | "displayName"
  | "headline"
  | "bio"
  | "locationNote"
  | "socials"
  | "projects"
  | "challenges"
  | "helpTopics"
>;

/**
 * The owner's way to change the card in place (#934): the same layout the
 * scanners read, with inputs where text goes and an eye on what can be hidden.
 * Hidden data stays on screen, grayed, so the owner sees what is withheld.
 */
export interface ProfileCardEdit {
  linksEditor?: ReactNode;
  headline: string;
  bio: string;
  locationNote: string;
  onHeadline: (value: string) => void;
  onBio: (value: string) => void;
  onLocationNote: (value: string) => void;
  headlineMax: number;
  bioMax: number;
  locationMax: number;
  /** The eye on the name: whether the full surname is shared. */
  surnameShared: boolean;
  onSurnameShared: (shared: boolean) => void;
  projectsShared: boolean;
  onProjectsShared: (shared: boolean) => void;
  /** Stands in for project names the card does not carry while they are hidden. */
  projectsPlaceholder: string;
}

/**
 * What a scanned person's profile shows below the avatar (#934, #935),
 * shared by the diary's person screen and the owner's own preview/editor so
 * both always lay out the same card. `avatar` is the caller's avatar (it owns
 * the collapse animation or the photo menu); `actions` is the tile row and
 * `afterBio` the reader's note section. `placeholder` stands in for
 * everything below the header while only a list's seed is known (#935).
 */
export function ProfileCard({
  data,
  avatar,
  actions,
  afterBio,
  beforeCategories,
  afterName,
  identityAccessory,
  nameColor,
  onImageHero = false,
  onNameLayout,
  edit,
  placeholder,
  revealBody = false,
}: {
  data: ProfileCardData;
  avatar: ReactNode;
  actions?: ReactNode;
  afterBio?: ReactNode;
  /** Shown instead of the body (skeletons, a load failure) while it is not known yet. */
  placeholder?: ReactNode;
  /** Fade the body in when it replaces `placeholder`. */
  revealBody?: boolean;
  /** Optional feature metadata above knowledge, within the same public profile. */
  beforeCategories?: ReactNode;
  /** A live state under the name (presence), not a section of its own. */
  afterName?: ReactNode;
  identityAccessory?: ReactNode;
  /** Over an image hero the headline uses the label color: muted gray fails contrast there. */
  onImageHero?: boolean;
  /** Name color over a tinted hero; defaults to the label color. */
  nameColor?: string;
  onNameLayout?: (event: LayoutChangeEvent) => void;
  edit?: ProfileCardEdit;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const headline = edit ? edit.headline : data.headline;
  const bio = edit ? edit.bio : data.bio;
  const locationNote = edit ? edit.locationNote : data.locationNote;
  const projectsDimmed = edit ? !edit.projectsShared : false;
  const projectEye = edit ? (
    <VisibilityToggle
      visible={edit.projectsShared}
      label={t("networkingShowProject")}
      onChange={edit.onProjectsShared}
    />
  ) : undefined;

  const rows: ReactNode[] = [];
  if (locationNote || edit) {
    rows.push(
      <DetailRow
        key="location"
        icon="mappin"
        label={t("directoryLocation")}
        value={locationNote ?? ""}
        valueNode={
          edit ? (
            <TextInput
              accessibilityLabel={t("networkingLocation")}
              maxLength={edit.locationMax}
              onChangeText={edit.onLocationNote}
              placeholder={t("networkingLocationPlaceholder")}
              placeholderTextColor={colors.tertiaryLabel}
              style={{
                color: colors.label,
                fontSize: type.callout.fontSize,
                lineHeight: 22,
                padding: 0,
              }}
              value={edit.locationNote}
            />
          ) : undefined
        }
      />,
    );
  }
  // Every project (#935). The first row
  // carries the owner's eye.
  let eyeUsed = false;
  for (const { kind, one, many } of PROJECT_KINDS) {
    const projects = data.projects.filter((project) => project.kind === kind);
    if (projects.length === 0) continue;
    if (edit) {
      rows.push(
        <DetailRow
          key={kind}
          dimmed={projectsDimmed}
          icon="hammer"
          label={t(projects.length === 1 ? one : many)}
          value={projects.map((project) => project.name).join("\n")}
          trailing={eyeUsed ? undefined : projectEye}
        />,
      );
    } else {
      // H18: each project opens its page; the server decides who may read it.
      for (const [index, project] of projects.entries()) {
        rows.push(
          <DetailRow
            key={`${kind}:${project.id}`}
            icon="hammer"
            label={index === 0 ? t(projects.length === 1 ? one : many) : undefined}
            value={project.name}
            onPress={() =>
              router.push({
                pathname: "/projects/[id]",
                params: { id: String(project.id), gallery: "1" },
              })
            }
          />,
        );
      }
    }
    eyeUsed = true;
  }
  if (edit && !eyeUsed) {
    rows.push(
      <DetailRow
        key="projects"
        dimmed={projectsDimmed}
        icon="hammer"
        value={edit.projectsPlaceholder}
        trailing={projectEye}
      />,
    );
  }
  if (data.challenges.length > 0) {
    if (edit) {
      rows.push(
        <DetailRow
          key="challenges"
          dimmed={projectsDimmed}
          icon="trophy"
          label={t("directoryChallenges")}
          value={data.challenges.map((challenge) => challenge.name).join("\n")}
        />,
      );
    } else {
      // Each challenge opens the gallery filtered to that challenge.
      for (const [index, challenge] of data.challenges.entries()) {
        rows.push(
          <DetailRow
            key={`challenge:${challenge.id}`}
            icon="trophy"
            label={index === 0 ? t("directoryChallenges") : undefined}
            value={challenge.name}
            onPress={() =>
              router.push({
                pathname: "/projects/gallery",
                params: { challengeId: String(challenge.id) },
              })
            }
          />,
        );
      }
    }
  }

  const header = (
    <View style={{ alignItems: "center", gap: 14 }}>
      {identityAccessory ? (
        <View style={{ position: "absolute", right: 0, top: 0 }}>{identityAccessory}</View>
      ) : null}
      {avatar}
      <View onLayout={onNameLayout} style={{ alignItems: "center", gap: 4, paddingHorizontal: 8 }}>
        <View style={{ alignItems: "center", flexDirection: "row", gap: 10 }}>
          <Text
            selectable
            accessibilityRole="header"
            style={{
              color: nameColor ?? colors.label,
              fontSize: type.title.fontSize,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {data.displayName}
          </Text>
          {edit ? (
            <VisibilityToggle
              visible={edit.surnameShared}
              label={t("networkingShowSurname")}
              onChange={edit.onSurnameShared}
            />
          ) : null}
        </View>
        {edit ? (
          <TextInput
            accessibilityLabel={t("networkingHeadline")}
            maxLength={edit.headlineMax}
            onChangeText={edit.onHeadline}
            placeholder={t("networkingHeadline")}
            placeholderTextColor={colors.tertiaryLabel}
            style={{
              color: colors.secondaryLabel,
              fontSize: type.callout.fontSize,
              lineHeight: 21,
              minWidth: 160,
              textAlign: "center",
            }}
            value={edit.headline}
          />
        ) : headline ? (
          <Text
            selectable
            style={{
              color: onImageHero ? colors.label : colors.secondaryLabel,
              fontSize: type.callout.fontSize,
              lineHeight: 21,
              textAlign: "center",
            }}
          >
            {headline}
          </Text>
        ) : null}
        {afterName}
      </View>
    </View>
  );
  const body = (
    <>
      {actions}

      {bio || edit ? (
        <Section>
          {edit ? (
            <TextInput
              accessibilityLabel={t("networkingBio")}
              maxLength={edit.bioMax}
              multiline
              onChangeText={edit.onBio}
              placeholder={t("networkingBio")}
              placeholderTextColor={colors.tertiaryLabel}
              style={{
                color: colors.label,
                fontSize: type.callout.fontSize,
                lineHeight: 23,
                minHeight: 96,
                paddingHorizontal: 16,
                paddingVertical: 14,
                textAlignVertical: "top",
              }}
              value={edit.bio}
            />
          ) : (
            <Text
              selectable
              style={{
                color: colors.label,
                fontSize: type.callout.fontSize,
                lineHeight: 23,
                paddingHorizontal: 16,
                paddingVertical: 14,
              }}
            >
              {bio}
            </Text>
          )}
        </Section>
      ) : null}

      {beforeCategories}
      {data.helpTopics?.length ? (
        <Section title={t("helpCategories")}>
          <Text selectable style={{ ...type.body, color: colors.label, padding: 16 }}>
            {data.helpTopics.map((topic) => topic.name).join(", ")}
          </Text>
        </Section>
      ) : null}
      {afterBio}

      {edit?.linksEditor ??
        (data.socials.length > 0 ? (
          <Section title={t("directoryLinks")}>
            {data.socials.map((link, index) => (
              <View key={`${link.kind}-${link.url}`}>
                {index > 0 ? <Separator inset={LINK_ROW_INSET} /> : null}
                <DetailRow
                  icon="link"
                  leading={<SocialTile kind={link.kind} />}
                  label={socialLabel(link, t)}
                  value={displayUrl(link.url)}
                  onPress={() => void Linking.openURL(link.url)}
                />
              </View>
            ))}
          </Section>
        ) : null)}

      {rows.length > 0 ? (
        <Section>
          {rows.map((row, index) => (
            <View key={(row as { key: string }).key}>
              {index > 0 ? <Separator inset={ROW_ICON_INSET} /> : null}
              {row}
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );
  return (
    <>
      {header}
      {placeholder ?? (revealBody ? <RevealView>{body}</RevealView> : body)}
    </>
  );
}
