import { useRouter } from "expo-router";
import type { ReactNode, Ref } from "react";
import {
  type LayoutChangeEvent,
  type StyleProp,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { ChallengeRow, useChallengeCompanies } from "@/components/challenge-rows";
import { ExpandableText } from "@/components/expandable-text";
import { useInk } from "@/components/form-ink";
import { Section, Separator } from "@/components/native-ui";
import { PageSection } from "@/components/page-section";
import { Chips, IdentityButtons, ProjectList } from "@/components/profile-facts";
import { DetailRow, VisibilityToggle } from "@/components/profile-parts";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RevealView } from "@/components/skeleton";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import type { DirectoryEntry } from "@/lib/directory";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

const ROW_ICON_INSET = 52;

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
  /** Only participants have a project to show and are asked what they study. */
  participant: boolean;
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
  nameRowRef,
  nameRowStyle,
  edit,
  placeholder,
  revealBody = false,
  cv,
  identityTrailing,
  pageHeader = false,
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
  /** The name line alone, without the headline and location below it: measured for the bar title and faded with it. */
  nameRowRef?: Ref<View>;
  nameRowStyle?: AnimatedStyle<StyleProp<ViewStyle>>;
  edit?: ProfileCardEdit;
  /** A reader's CV button, beside the person's networks. */
  cv?: { busy: boolean; onPress: () => void };
  /** The reader's own actions, at the end of the row of networks (#935). */
  identityTrailing?: ReactNode;
  /** The page's header draws the avatar, the name and the headline (H55): the card starts below. */
  pageHeader?: boolean;
}) {
  const ink = useInk();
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

  // Each challenge opens the gallery filtered to that challenge.
  const openChallenge = (id: number) =>
    router.push({ pathname: "/projects/gallery", params: { challengeId: String(id) } });
  // Without a project to sit under (an older server), a challenge is listed on its own.
  const placed = new Set(data.projects.flatMap((project) => project.challengeIds ?? []));
  const unplaced = data.challenges.filter((challenge) => !placed.has(challenge.id));

  const {
    companies,
    error: companiesError,
    reload: reloadCompanies,
  } = useChallengeCompanies(edit ? [] : data.challenges.map((challenge) => challenge.id));

  const rows: ReactNode[] = [];
  if (edit) {
    rows.push(
      <DetailRow
        key="location"
        icon="mappin"
        label={t("networkingLocation")}
        value={locationNote ?? ""}
        valueNode={
          <>
            <TextInput
              accessibilityLabel={t("networkingLocation")}
              accessibilityHint={t("networkingLocationHint")}
              maxLength={edit.locationMax}
              onChangeText={edit.onLocationNote}
              placeholder={t("networkingLocationPlaceholder")}
              keyboardAppearance={ink.scheme}
              placeholderTextColor={ink.tertiaryLabel}
              style={{
                color: ink.label,
                fontSize: type.callout.fontSize,
                lineHeight: 22,
                padding: 0,
              }}
              value={edit.locationNote}
            />
            <Text style={{ ...type.footnote, color: ink.secondaryLabel }}>
              {t("networkingLocationHint")}
            </Text>
          </>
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
    }
    eyeUsed = true;
  }
  if (edit?.participant && !eyeUsed) {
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
  if (edit && data.challenges.length > 0) {
    rows.push(
      <DetailRow
        key="challenges"
        dimmed={projectsDimmed}
        icon="trophy"
        label={t("directoryChallenges")}
        value={data.challenges.map((challenge) => challenge.name).join("\n")}
      />,
    );
  }

  // Pulled to the trailing edge by their own targets' padding, as the glyphs at the leading one.
  const actionsAtEnd = identityTrailing ? (
    <View
      style={{ alignItems: "center", flexDirection: "row", marginRight: -11, marginVertical: -11 }}
    >
      {identityTrailing}
    </View>
  ) : undefined;
  const identityRow = (
    // With a bio, the reader's actions sit on the About title's line instead (#935).
    <IdentityButtons
      links={data.socials}
      cv={cv}
      bare={pageHeader}
      trailing={pageHeader && (bio || locationNote) ? undefined : identityTrailing}
    />
  );
  const header = (
    <View style={{ alignItems: "center", gap: pageHeader ? space.sm : 14 }}>
      {identityAccessory ? (
        <View style={{ position: "absolute", right: 0, top: 0 }}>{identityAccessory}</View>
      ) : null}
      {pageHeader ? null : avatar}
      {/* Under a page header the name is drawn above: an empty block would only add a gap. */}
      <View
        onLayout={onNameLayout}
        style={[
          { alignItems: "center", gap: 4, paddingHorizontal: 8 },
          pageHeader ? { display: "none" } : null,
        ]}
      >
        {pageHeader ? null : (
          <Animated.View
            ref={nameRowRef}
            style={[{ alignItems: "center", flexDirection: "row", gap: 10 }, nameRowStyle]}
          >
            <Text
              selectable
              accessibilityRole="header"
              style={{
                color: nameColor ?? ink.label,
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
          </Animated.View>
        )}
        {edit ? (
          <View style={{ alignItems: "center", gap: 2, paddingTop: space.xs }}>
            <Text style={{ ...type.footnote, color: ink.secondaryLabel, textAlign: "center" }}>
              {t(edit.participant ? "networkingHeadline" : "networkingHeadlineWork")}
            </Text>
            <TextInput
              accessibilityLabel={t(
                edit.participant ? "networkingHeadline" : "networkingHeadlineWork",
              )}
              maxLength={edit.headlineMax}
              onChangeText={edit.onHeadline}
              placeholder={t(
                edit.participant
                  ? "networkingHeadlinePlaceholder"
                  : "networkingHeadlineWorkPlaceholder",
              )}
              keyboardAppearance={ink.scheme}
              placeholderTextColor={ink.tertiaryLabel}
              style={{
                color: ink.label,
                fontSize: type.callout.fontSize,
                lineHeight: 21,
                minWidth: 160,
                textAlign: "center",
              }}
              value={edit.headline}
            />
          </View>
        ) : headline && !pageHeader ? (
          <Text
            selectable
            style={{
              color: onImageHero ? colors.label : ink.secondaryLabel,
              fontSize: type.callout.fontSize,
              lineHeight: 21,
              textAlign: "center",
            }}
          >
            {headline}
          </Text>
        ) : null}
        {!edit && !pageHeader && locationNote ? (
          <View
            accessible
            accessibilityLabel={`${t("directoryLocation")}, ${locationNote}`}
            style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
          >
            <SymbolView accessible={false} name="mappin" size={13} tintColor={ink.secondaryLabel} />
            <Text selectable style={{ ...type.subhead, color: ink.secondaryLabel }}>
              {locationNote}
            </Text>
          </View>
        ) : null}
        {afterName}
      </View>
      {/* #935: a person's page reads as one block under the name, as event apps' profiles do:
          bio, then quiet facts with their icons, then the networks. */}
      {pageHeader && !edit && (afterName || locationNote) ? (
        <View
          style={{
            alignItems: "center",
            alignSelf: "stretch",
            flexDirection: "row",
            gap: space.sm,
          }}
        >
          <View
            style={{
              columnGap: space.lg,
              flex: 1,
              flexDirection: "row",
              flexWrap: "wrap",
              rowGap: space.xs,
            }}
          >
            {afterName}
            {locationNote ? (
              <MetaFact icon="mappin" label={locationNote} caption={t("directoryLocation")} />
            ) : null}
          </View>
          {/* #935: the reader's actions share the location's line when there is one. */}
          {locationNote ? actionsAtEnd : null}
        </View>
      ) : null}
      {edit || (pageHeader && bio) ? null : identityRow}
    </View>
  );
  const body = (
    <>
      {actions}

      {edit ? (
        <Section>
          <TextInput
            accessibilityLabel={t("networkingBio")}
            maxLength={edit.bioMax}
            multiline
            onChangeText={edit.onBio}
            placeholder={t("networkingBio")}
            keyboardAppearance={ink.scheme}
            placeholderTextColor={ink.tertiaryLabel}
            style={{
              color: ink.label,
              fontSize: type.callout.fontSize,
              lineHeight: 23,
              minHeight: 96,
              paddingHorizontal: 16,
              paddingVertical: 14,
              textAlignVertical: "top",
            }}
            value={edit.bio}
          />
        </Section>
      ) : bio && pageHeader ? (
        <PageSection title={t("profileAbout")} trailing={locationNote ? undefined : actionsAtEnd}>
          {/* One block: the networks sit under the bio, without a hairline between them. */}
          <View style={{ gap: space.md }}>
            <ExpandableText text={bio} />
            {identityRow}
          </View>
        </PageSection>
      ) : bio ? (
        <ExpandableText text={bio} centred />
      ) : null}

      {beforeCategories}
      {afterBio}
      {data.helpTopics?.length ? (
        <Chips
          title={t("helpCategories")}
          items={data.helpTopics.map((topic) => ({ key: topic.name, label: topic.name }))}
        />
      ) : null}

      {edit ? edit.linksEditor : null}

      {/* H18: each project opens its page; the server decides who may read it. */}
      {!edit && data.projects.length > 0 ? (
        <ProjectList
          title={t(data.projects.length === 1 ? "directoryProject" : "directoryProjects")}
          projects={data.projects.map((project) => ({
            id: project.id,
            name: project.name,
            onPress: () =>
              router.push({
                pathname: "/projects/[id]",
                params: { id: String(project.id), gallery: "1" },
              }),
            challenges: data.challenges
              .filter((challenge) => project.challengeIds?.includes(challenge.id))
              .map((challenge) => ({
                ...challenge,
                company: companies.get(challenge.id),
                onPress: () => openChallenge(challenge.id),
              })),
          }))}
        />
      ) : null}
      {!edit && unplaced.length > 0 ? (
        <PageSection
          title={t(unplaced.length === 1 ? "directoryChallenge" : "directoryChallenges")}
        >
          {unplaced.map((challenge) => (
            <ChallengeRow
              key={challenge.id}
              name={challenge.name}
              company={companies.get(challenge.id)}
              onPress={() => openChallenge(challenge.id)}
            />
          ))}
        </PageSection>
      ) : null}

      {companiesError ? <RequestFeedback error={companiesError} onRetry={reloadCompanies} /> : null}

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

/** A quiet fact under a person's name: its symbol and its words, in the secondary colour. */
export function MetaFact({
  icon,
  label,
  caption,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  caption?: string;
}) {
  const ink = useInk();
  return (
    <View
      accessible
      accessibilityLabel={caption ? `${caption}, ${label}` : label}
      style={{ alignItems: "center", flexDirection: "row", gap: 6, maxWidth: "100%" }}
    >
      <SymbolView accessible={false} name={icon} size={15} tintColor={ink.secondaryLabel} />
      <Text selectable style={{ ...type.subhead, color: ink.secondaryLabel, flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}
