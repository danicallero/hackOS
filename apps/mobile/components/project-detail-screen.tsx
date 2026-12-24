import { fieldUploadMaxMb, MAX_IMAGES_PER_FIELD, type TemplateField } from "@hackos/shared/forms";
import { resolveRoom } from "@hackos/shared/localized-text";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import * as WebBrowser from "expo-web-browser";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { CopyLinkButton } from "@/components/copy-link-button";
import { DynamicForm } from "@/components/dynamic-form";
import { EmptyArt } from "@/components/empty-art";
import { FloatingBackButton } from "@/components/floating-back-button";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { InkContext } from "@/components/form-ink";
import { EntryBackToolbar } from "@/components/header-back-button";
import { ActionButton, InfoRow, Section, Separator } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectGithubLink } from "@/components/project-github";
import {
  ActionTile,
  ActionTiles,
  LockedMark,
  OpenSection,
  ProjectBackdrop,
  ProjectMeshHero,
  StateMark,
  TeamStack,
  WASH_INK,
} from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useScrollBleed } from "@/components/side-bleed";
import { SocialGlyph } from "@/components/social-glyph";
import { SymbolView } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { compressPhotoFile, savePhotoWithin } from "@/lib/compress-photo";
import type { DiaryEntry } from "@/lib/diary";
import { formatEventTime } from "@/lib/event-time";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import { useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { useEditionList } from "@/lib/me-context";
import { isTransientError } from "@/lib/offline-error";
import type { StateTone } from "@/lib/projects";
import {
  type NativeProject,
  type ProjectFile,
  type ProjectQueueEntry,
  parseNativeProject,
  projectMutation,
  projectStateOf,
  queueEntryOf,
  queueStatusOf,
  settleProjectDrafts,
  trackProjectTask,
} from "@/lib/projects";
import { reportContent } from "@/lib/reports";
import { useProjectDraft } from "@/lib/use-project-draft";
import { useRead } from "@/lib/use-read";
import { colors, isAccessibilityTextSize, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { SCREEN_TITLE } from "@/theme/screen-title";

/** `embedded` (two-pane Gallery) takes the project from props and leaves the header alone. */
export function ProjectDetailScreen({
  id: idProp,
  gallery: galleryProp,
  embedded = false,
}: {
  id?: string;
  gallery?: string;
  embedded?: boolean;
}) {
  const params = useLocalSearchParams<{ id: string; gallery?: string }>();
  const id = idProp ?? params.id;
  const gallery = galleryProp ?? params.gallery;
  const [project, setProject] = useState<NativeProject | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [epoch, setEpoch] = useState(0);
  const navigation = useNavigation();
  const router = useRouter();
  const androidHeader = process.env.EXPO_OS === "android" && !embedded;
  useLayoutEffect(() => {
    if (androidHeader) navigation.setOptions({ headerShown: false });
  }, [androidHeader, navigation]);
  // Set before the first paint and independent of the load: options that arrive with the data
  // move the content inset and make the page jump up.
  useLayoutEffect(() => {
    if (!embedded && !androidHeader)
      navigation.setOptions({
        title: "",
        headerLargeTitle: false,
        // The image wash starts at the top of the scroll content: an opaque bar would cut it off under the title.
        headerTransparent: true,
        scrollEdgeEffects: { top: "soft" },
        headerLargeTitleShadowVisible: false,
        headerShadowVisible: false,
      });
  }, [navigation, embedded, androidHeader]);
  // Quiet reload for pull-to-refresh and after actions: the screen keeps showing the project.
  const refresh = useCallback(async () => {
    // H20: saves and uploads from a previous visit land before the reload.
    if (!gallery) await settleProjectDrafts(Number(id));
    setProject(
      parseNativeProject(
        await apiFetch<unknown>(`${gallery ? "/api/public/projects" : "/api/me/projects"}/${id}`),
      ),
    );
    setEpoch((current) => current + 1);
  }, [id, gallery]);
  const load = useCallback(async () => {
    setError(null);
    try {
      await refresh();
    } catch (cause) {
      setError(cause as Error);
    }
  }, [refresh]);
  useEffect(() => {
    setProject(null);
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (!gallery) return;
      const timer = setInterval(() => {
        void refresh()
          .then(() => setError(null))
          .catch((cause) => setError(cause as Error));
      }, 15000);
      return () => clearInterval(timer);
    }, [gallery, refresh]),
  );
  // A refusal answers the same on every retry.
  const final = error !== null && !isTransientError(error);
  const body =
    error && (!project || final) ? (
      // Inside a ScrollView so the native header's inset keeps it below the bar.
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16 }}
      >
        <RequestFeedback error={error} onRetry={() => void load()} />
      </ScrollView>
    ) : !project ? (
      <RequestFeedback loading />
    ) : gallery ? (
      <ProjectReadView project={project} onRefresh={refresh} titleHeader={embedded} />
    ) : (
      <ProjectEditor key={`${id}:${epoch}`} project={project} reload={refresh} />
    );
  if (!androidHeader)
    return (
      <>
        {embedded ? null : (
          <EntryBackToolbar fallback={gallery ? "/projects/gallery" : "/(tabs)/queue"} />
        )}
        {error && project && !final ? (
          <RequestFeedback error={error} onRetry={() => void load()} />
        ) : null}
        {body}
      </>
    );
  return (
    <>
      <FloatingBackButton
        onPress={() => safeBack(router, gallery ? "/projects/gallery" : "/(tabs)/queue")}
      />
      <View style={{ flex: 1 }}>{body}</View>
    </>
  );
}

function useAndroidBarClearance(): number {
  const insets = useSafeAreaInsets();
  return process.env.EXPO_OS === "android" ? insets.top + 44 : 0;
}

/**
 * The scroll-edge marker belongs to iOS's native header; on Android it throws while mounting
 * ("[RNScreens] Failed to insert view").
 */
function ScrollEdgeMarker({
  hideEdges,
  children,
}: {
  hideEdges: boolean;
  children: NonNullable<ReactNode>;
}) {
  if (process.env.EXPO_OS !== "ios") return <View style={{ flex: 1 }}>{children}</View>;
  return (
    <ScrollViewMarker
      style={{ flex: 1 }}
      scrollEdgeEffects={
        hideEdges
          ? { top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" }
          : { top: "soft" }
      }
    >
      {children}
    </ScrollViewMarker>
  );
}

/** H18, H48 */
function useProjectHero(files: ProjectFile[] | undefined) {
  const dark = useColorScheme() === "dark";
  const first = files?.find((file) => file.mimeType.startsWith("image/"));
  const uri = first ? (first.thumbnailUrl ?? first.url) : null;
  const photoForeground = useImageHeroForeground(uri, dark, NO_PHOTO_TINT);
  return { dark, uri, foreground: uri ? photoForeground : undefined };
}

function ProjectHero({ dark, uri, tone }: { dark: boolean; uri: string | null; tone?: StateTone }) {
  return uri ? (
    <ImageHero uri={uri} dark={dark} testID="project-hero" />
  ) : (
    <ProjectMeshHero tone={tone} />
  );
}

/** H18/H60: display only server-approved photos and published winner fields. */
export function ProjectReadView({
  project,
  onRefresh,
  titleHeader = false,
}: {
  project: NativeProject;
  onRefresh?: () => Promise<void>;
  titleHeader?: boolean;
}) {
  const { t } = useLocale();
  const showEdition = useEditionList().length > 1;
  const readable = useParticipantLayout("list");
  const router = useRouter();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<Error | null>(null);
  const projectHero = useProjectHero(project.files);
  const { progress, scrollY, ref: nameRef, update: revealTitle } = useNameReveal(useBarCentreY());
  const largeTitle = useLargeTitleFade(progress);
  const barClearance = useAndroidBarClearance();
  const bleed = useScrollBleed(titleHeader ? "right" : "both");
  return (
    <>
      <ScrollEdgeMarker hideEdges={titleHeader}>
        <ScrollView
          onScroll={(event) => revealTitle(event.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          refreshControl={
            onRefresh ? (
              <AppRefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void onRefresh()
                    .then(() => setRefreshError(null))
                    .catch((cause) =>
                      setRefreshError(cause instanceof Error ? cause : new Error(String(cause))),
                    )
                    .finally(() => setRefreshing(false));
                }}
              />
            ) : undefined
          }
          contentInsetAdjustmentBehavior={titleHeader ? "never" : "automatic"}
          contentContainerStyle={{
            ...bleed.content,
            paddingBottom: 32,
            paddingTop: titleHeader ? Math.max(16, headerHeight - 52) : barClearance + 16,
          }}
          style={{ backgroundColor: colors.background, ...bleed.scroll }}
        >
          <ProjectHero {...projectHero} tone={projectStateOf(project).tone} />
          <View style={{ ...readable.content, gap: 24 }}>
            {refreshError ? (
              <RequestFeedback
                error={refreshError}
                onRetry={() => {
                  if (!onRefresh || refreshing) return;
                  setRefreshing(true);
                  void onRefresh()
                    .then(() => setRefreshError(null))
                    .catch((cause) => setRefreshError(cause as Error))
                    .finally(() => setRefreshing(false));
                }}
              />
            ) : null}
            <Animated.Text
              accessibilityRole="header"
              ref={nameRef}
              style={[
                { color: projectHero.foreground ?? colors.label, ...SCREEN_TITLE },
                largeTitle,
              ]}
            >
              {project.name}
            </Animated.Text>
            <StateMark
              label={t(projectStateOf(project).key)}
              tone={projectStateOf(project).tone}
              size="subhead"
            />
            {project.members.length > 1 ? <TeamStack members={project.members} /> : null}
            <ActionTiles>
              {project.isMember ? (
                <ActionTile
                  primary
                  icon="pencil"
                  label={t("edit")}
                  onPress={() => router.push(`/projects/${project.id}`)}
                />
              ) : null}
              {project.githubUrl ? (
                <ActionTile
                  primary={!project.isMember}
                  icon="link"
                  leading={
                    <SocialGlyph
                      kind="github"
                      size={22}
                      color={(project.isMember ? colors.label : colors.background) as string}
                    />
                  }
                  label="GitHub"
                  onPress={() => void WebBrowser.openBrowserAsync(project.githubUrl as string)}
                />
              ) : null}
              {project.isMember ? null : (
                <ActionTile
                  icon="flag"
                  label={t("reportContent")}
                  onPress={() => reportContent({ projectId: project.id }, t)}
                />
              )}
              <CopyLinkButton
                projectId={project.id}
                submitted={project.submissionStatus === "submitted"}
              />
            </ActionTiles>
            {showEdition && project.edition ? (
              <OpenSection>
                <InfoRow icon="calendar" label={t("projectEdition")} value={project.edition.name} />
              </OpenSection>
            ) : null}
            {project.winners?.length ? (
              <OpenSection>
                {project.winners.map((winner, index) => (
                  <View key={`${winner.challengeId}:${winner.rank}`}>
                    {index > 0 ? <Separator trailingInset={space.lg} /> : null}
                    <InfoRow
                      icon="trophy.fill"
                      label={t("projectWinner")}
                      value={winner.challengeTitle ?? String(winner.rank)}
                    />
                  </View>
                ))}
              </OpenSection>
            ) : null}
            <DynamicForm
              template={project.template}
              sections={project.sections}
              responses={project.responses}
              readOnly
              files={project.files}
            />
            <OpenSection title={t("projectTeam")}>
              <ProjectMembers project={project} />
            </OpenSection>
            <ChallengeStates project={project} chosen={project.challenges} />
          </View>
        </ScrollView>
      </ScrollEdgeMarker>
      {!titleHeader ? (
        <ScrollBarTitle
          progress={progress}
          title={project.name}
          subtitle={t(projectStateOf(project).key)}
          end={16}
          padded
          scrollY={scrollY}
          backdrop={<ProjectBackdrop uri={projectHero.uri} tone={projectStateOf(project).tone} />}
          hero={<ProjectHero {...projectHero} tone={projectStateOf(project).tone} />}
        />
      ) : null}
    </>
  );
}

/** Presentations match a challenge by title. */
function challengeSymbol(status: string | undefined, submitted: boolean, won: boolean) {
  if (won) return "trophy.fill";
  switch (status) {
    case "waiting":
      return "list.number";
    case "called":
      return "door.left.hand.closed";
    case "in_room":
    case "presenting":
      return "door.left.hand.open";
    case "completed":
      return "checkmark.circle";
    default:
      return submitted ? "checkmark.circle" : "pencil";
  }
}

function ChallengeStates({
  project,
  chosen,
  draftState = false,
}: {
  project: NativeProject;
  chosen: NativeProject["challenges"];
  draftState?: boolean;
}) {
  const { t, language } = useLocale();
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const router = useRouter();
  // The same endpoint My queue reads: it knows the room a presentation was called to.
  const [entries, setEntries] = useState<ProjectQueueEntry[]>([]);
  const readEntries = useCallback(() => apiFetch<ProjectQueueEntry[]>("/api/queue/me"), []);
  const queueRead = useRead(project.isMember ? readEntries : null, (result) =>
    setEntries(Array.isArray(result) ? result : []),
  );
  if (!chosen.length) return null;
  return (
    <OpenSection title={t(chosen.length === 1 ? "projectChallenge" : "projectChallenges")}>
      {queueRead.error ? (
        <RequestFeedback error={queueRead.error} onRetry={queueRead.retry} />
      ) : null}
      {chosen.map((challenge, index) => {
        const presentation = project.presentations.find((item) => item.title === challenge.title);
        const won = project.winners?.some((winner) => winner.challengeId === challenge.id);
        const entry = queueEntryOf(entries, project.id, challenge);
        // The entry is the live read of this queue; the presentation is the fallback.
        const status = entry?.status ?? presentation?.status;
        const queued = status
          ? queueStatusOf(
              {
                status,
                position: entry ? entry.position : presentation?.position,
                etaMinutes: entry?.etaMinutes,
                room: entry?.room && resolveRoom(entry.room, language),
              },
              t,
            )
          : null;
        const submitted = project.submissionStatus === "submitted";
        const state = won
          ? { label: t("projectWinner"), tone: "accent" as const }
          : (queued ??
            (draftState
              ? {
                  label: t(submitted ? "projectSubmitted" : "projectDraft"),
                  tone: submitted ? ("success" as const) : ("warning" as const),
                }
              : null));
        return (
          <View key={challenge.id}>
            {index > 0 ? <Separator trailingInset={space.lg} /> : null}
            <PressableFeedback
              feedback="row"
              accessibilityRole="button"
              accessibilityLabel={[challenge.title, state?.label].filter(Boolean).join(", ")}
              onPress={() =>
                router.push({
                  pathname: "/projects/challenge",
                  params: { challengeId: String(challenge.id) },
                })
              }
              style={{
                alignItems: "center",
                flexDirection: "row",
                gap: space.md,
                minHeight: 56,
                paddingHorizontal: space.lg,
                paddingVertical: space.row,
              }}
            >
              <TitleLine
                gap={space.md}
                style={{ flex: 1 }}
                trailing={
                  accessibilityText ? (
                    challenge.mandatory ? (
                      <Text style={[type.footnote, { color: colors.secondaryLabel }]}>
                        {t("projectRequired")}
                      </Text>
                    ) : null
                  ) : (
                    <Text
                      style={[
                        type.footnote,
                        { color: colors.secondaryLabel, minWidth: 64, textAlign: "right" },
                      ]}
                    >
                      {challenge.mandatory ? t("projectRequired") : ""}
                    </Text>
                  )
                }
              >
                <View style={{ gap: space.hair }}>
                  <Text numberOfLines={2} style={[type.body, { color: colors.label }]}>
                    {challenge.title}
                  </Text>
                  {state ? (
                    <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                      <SymbolView
                        name={challengeSymbol(presentation?.status, submitted, Boolean(won))}
                        size={14}
                        tintColor={colors.label}
                        accessible={false}
                      />
                      <Text
                        numberOfLines={1}
                        style={[type.subhead, { color: colors.label, flexShrink: 1 }]}
                      >
                        {state.label}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </TitleLine>
              <SymbolView
                accessible={false}
                name="chevron.right"
                size={12}
                tintColor={colors.tertiaryLabel}
              />
            </PressableFeedback>
          </View>
        );
      })}
    </OpenSection>
  );
}

/** #935 */
function useContactIds(): { ids: ReadonlySet<number>; error: Error | null; reload: () => void } {
  const [ids, setIds] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<Error | null>(null);
  const reload = useCallback(() => {
    const read = async () => {
      const { items } = await apiFetch<{ items: DiaryEntry[] }>("/api/me/diary");
      setIds(new Set(items.flatMap((item) => (item.person ? [item.person.userId] : []))));
      setError(null);
    };
    void read().catch((cause) => {
      // Contacts need event access: without it the team is a list of names.
      if (cause instanceof ApiError && cause.status === 403) return;
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    });
  }, []);
  useFocusEffect(reload);
  return { ids, error, reload };
}

function ProjectMembers({ project }: { project: NativeProject }) {
  const { t } = useLocale();
  const router = useRouter();
  const { ids: contacts, error, reload } = useContactIds();
  return (
    <>
      {project.members.map((member, index) => (
        <View key={member.userId}>
          {index > 0 ? <Separator inset={72} trailingInset={space.lg} /> : null}
          <PressableFeedback
            feedback="opacity"
            // Not disabled: a member outside the contacts is still readable, only not a link.
            accessibilityRole={contacts.has(member.userId) ? "button" : undefined}
            onPress={
              contacts.has(member.userId)
                ? () => router.push(`/people/${member.userId}`)
                : undefined
            }
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: 12,
              minHeight: 60,
              paddingHorizontal: 16,
              paddingVertical: 8,
            }}
          >
            <PersonAvatar
              userId={member.userId}
              size={40}
              name={member.name ?? "?"}
              uri={member.photoUrl ?? null}
            />
            <TitleLine
              gap={12}
              style={{ flex: 1 }}
              trailing={
                member.status && member.status !== "active" ? (
                  <Text style={{ color: colors.secondaryLabel, fontSize: type.subhead.fontSize }}>
                    {t(member.status === "invited" ? "projectInvited" : "projectDeclined")}
                  </Text>
                ) : null
              }
            >
              <Text style={{ color: colors.label, fontSize: type.body.fontSize }}>
                {member.name}
              </Text>
            </TitleLine>
            {contacts.has(member.userId) ? (
              <SymbolView
                accessible={false}
                name="chevron.right"
                size={14}
                tintColor={colors.tertiaryLabel}
              />
            ) : null}
          </PressableFeedback>
        </View>
      ))}
      {error ? <RequestFeedback error={error} onRetry={reload} /> : null}
    </>
  );
}

const PHOTO_EDGE = 2048;

/** H16: every photo leaves the device as a JPEG within the cap. */
async function pickPhotos(limit: number, maxBytes: number) {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: true,
    quality: 1,
  });
  if (picked.canceled) return [];
  const parts: { uri: string; name: string }[] = [];
  for (const [index, asset] of picked.assets.slice(0, limit).entries()) {
    let context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > PHOTO_EDGE)
      context = context.resize(
        asset.width >= asset.height ? { width: PHOTO_EDGE } : { height: PHOTO_EDGE },
      );
    const uri = await savePhotoWithin(await context.renderAsync(), maxBytes);
    const base = (asset.fileName ?? `photo-${index + 1}`).replace(/\.[^.]+$/, "");
    parts.push({ uri, name: `${base}.jpg` });
  }
  return parts;
}

async function pickDocument(field: TemplateField, maxBytes: number) {
  const picked = await DocumentPicker.getDocumentAsync({
    type: field.allowed_file_types?.length ? field.allowed_file_types : "*/*",
    copyToCacheDirectory: true,
  });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return [];
  // A photo picked as a file is shrunk like any other photo instead of refused.
  if (asset.mimeType?.startsWith("image/") && (asset.size ?? 0) > maxBytes) {
    const base = asset.name.replace(/\.[^.]+$/, "");
    return [{ uri: await compressPhotoFile(asset.uri, maxBytes), name: `${base}.jpg` }];
  }
  return [{ uri: asset.uri, name: asset.name }];
}

export function ProjectEditor({
  project,
  reload,
}: {
  project: NativeProject;
  reload: () => Promise<void>;
}) {
  const { t, language } = useLocale();
  const readable = useParticipantLayout("detail");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const draft = useProjectDraft(project);
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [name, setName] = useState(project.name);
  const savedName = useRef(project.name);
  const [files, setFiles] = useState(project.files ?? []);
  const projectHero = useProjectHero(files);
  const [nameMissing, setNameMissing] = useState(false);
  const saveName = useCallback(
    async (next: string) => {
      const trimmed = next.trim();
      if (!trimmed || trimmed === savedName.current) return;
      await projectMutation(`/api/me/projects/${project.id}`, "PATCH", { name: trimmed });
      savedName.current = trimmed;
    },
    [project.id],
  );
  // H20: leaving never waits or blocks; saves and uploads finish in the
  // background and the next open of this project waits for them.
  const latest = useRef({ draft, name, saveName });
  latest.current = { draft, name, saveName };
  useEffect(
    () =>
      navigation.addListener("beforeRemove", () => {
        const current = latest.current;
        void trackProjectTask(
          project.id,
          Promise.allSettled([current.draft.flush(), current.saveName(current.name)]),
        );
      }),
    [navigation, project.id],
  );
  const [chosen, setChosen] = useState(project.challenges);
  const [members, setMembers] = useState(project.members);
  const canEdit = project.canEdit === true;
  const blocked = busy || !canEdit || draft.state === "conflict";
  const submitted = project.submissionStatus === "submitted";
  const showSubmit = Boolean(project.canWithdraw) || (canEdit && project.canSubmit !== false);
  // The challenge and invite sheets change the project: refresh when returning.
  const [teamError, setTeamError] = useState<Error | null>(null);
  const refreshTeam = useCallback(() => {
    setTeamError(null);
    void apiFetch<NativeProject>(`/api/me/projects/${project.id}`)
      .then((fresh) => {
        setChosen((current) => fresh.challenges ?? current);
        setMembers((current) => fresh.members ?? current);
      })
      .catch((cause) => setTeamError(cause as Error));
  }, [project.id]);
  useFocusEffect(refreshTeam);
  async function run(action: () => Promise<unknown>, refresh = true) {
    setBusy(true);
    setError(null);
    try {
      await draft.flush();
      await saveName(name);
      await action();
      if (refresh) await reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setBusy(false);
    }
  }
  const [refreshing, setRefreshing] = useState(false);
  const { progress, scrollY, ref: nameRef, update: revealTitle } = useNameReveal(useBarCentreY());
  const largeTitle = useLargeTitleFade(progress);
  const barClearance = useAndroidBarClearance();
  const bleed = useScrollBleed();
  async function pullRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      // Pending edits land first, so the reload cannot discard them.
      await draft.flush();
      await saveName(name);
      await reload();
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setRefreshing(false);
    }
  }
  async function upload(field: TemplateField) {
    setError(null);
    try {
      const current = draft.responses[field.key];
      const limit = fieldUploadMaxMb(field) * 1024 * 1024;
      const parts =
        field.kind === "images"
          ? await pickPhotos(
              MAX_IMAGES_PER_FIELD - (Array.isArray(current) ? current.length : 0),
              limit,
            )
          : await pickDocument(field, limit);
      if (!parts.length) return;
      setUploading(field.key);
      await trackProjectTask(
        project.id,
        (async () => {
          for (const part of parts) {
            const file = new File(part.uri);
            if (file.size && file.size > limit) throw new Error(t("projectTooLarge"));
            const body = new FormData();
            // H16/H20: Expo fetch serializes File bytes; legacy React Native uri parts are unsupported.
            body.append("file", file, part.name);
            let result: ProjectFile;
            try {
              result = await apiFetch<ProjectFile>(
                `/api/me/projects/${project.id}/uploads?fieldKey=${encodeURIComponent(field.key)}`,
                // One key per file: several photos share the same path and empty body signature.
                { method: "POST", body, headers: { "Idempotency-Key": createIdempotencyKey() } },
              );
            } catch (cause) {
              if (cause instanceof ApiError && cause.status === 413)
                throw new Error(t("projectTooLarge"));
              throw cause;
            }
            setFiles((existing) => [...existing, { ...result, previewUri: part.uri }]);
            // Saved even if the editor has closed meanwhile (see useProjectDraft).
            draft.change(
              field.key,
              field.kind === "images"
                ? (answer: unknown) => [...(Array.isArray(answer) ? answer : []), result.objectKey]
                : result.objectKey,
            );
          }
        })(),
      );
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setUploading(null);
    }
  }
  const deadline = project.submissionsCloseAt
    ? formatEventTime(project.submissionsCloseAt, language, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;
  const state = projectStateOf(project);
  const saveCaption = !canEdit
    ? { label: t("projectEditingClosed"), tone: "neutral" as const }
    : draft.state === "saved"
      ? { label: t("projectSaved"), tone: "success" as const }
      : draft.state === "saving"
        ? { label: t("projectSaving"), tone: "neutral" as const }
        : { label: t("projectUnsaved"), tone: "warning" as const };
  return (
    <>
      <ProjectBackdrop uri={projectHero.uri} tone={state.tone} />
      <InkContext.Provider value={WASH_INK}>
        <ScrollEdgeMarker hideEdges={false}>
          <ScrollView
            onScroll={(event) => revealTitle(event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
            automaticallyAdjustKeyboardInsets
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <AppRefreshControl refreshing={refreshing} onRefresh={() => void pullRefresh()} />
            }
            contentContainerStyle={{
              ...bleed.content,
              paddingBottom: Math.max(32, insets.bottom + 16),
              paddingTop: barClearance + 16,
            }}
            style={bleed.scroll}
          >
            <ProjectHero {...projectHero} tone={state.tone} />
            <View style={{ ...readable.content, gap: 24 }}>
              {state.art ? (
                <View style={{ alignItems: "center" }}>
                  <EmptyArt kind={state.art} />
                </View>
              ) : null}
              <View style={{ gap: space.xs }}>
                <View
                  style={{
                    alignItems: "center",
                    flexDirection: "row",
                    gap: space.md,
                    justifyContent: "space-between",
                  }}
                >
                  <StateMark label={t(state.key)} tone={state.tone} size="subhead" />
                  {canEdit ? (
                    <LockedMark label={saveCaption.label} showLock={false} />
                  ) : (
                    <LockedMark label={saveCaption.label} />
                  )}
                </View>
                <Animated.View ref={nameRef} style={largeTitle}>
                  <TextInput
                    accessibilityLabel={t("projectName")}
                    value={name}
                    onChangeText={(next) => {
                      setName(next);
                      setNameMissing(false);
                    }}
                    onEndEditing={() => {
                      setNameMissing(!name.trim());
                      void saveName(name).catch((cause) => setError(cause as Error));
                    }}
                    editable={!blocked}
                    multiline
                    placeholder={t("projectName")}
                    placeholderTextColor={colors.tertiaryLabel}
                    returnKeyType="done"
                    scrollEnabled={false}
                    style={[type.title, { color: colors.label, padding: 0 }]}
                  />
                  {nameMissing ? (
                    <Text
                      accessibilityRole="alert"
                      style={{ color: colors.destructiveText, fontSize: type.footnote.fontSize }}
                    >
                      {t("projectRequired")}
                    </Text>
                  ) : null}
                </Animated.View>
                {deadline ? (
                  <OpenSection>
                    <InfoRow icon="clock" label={t("projectDeadline")} value={deadline} />
                  </OpenSection>
                ) : null}
              </View>
              <ActionTiles>
                {project.canWithdraw ? (
                  <ActionTile
                    primary
                    icon="arrow.uturn.backward"
                    label={t("projectWithdraw")}
                    disabled={busy}
                    busy={busy}
                    onPress={() =>
                      alert(t("projectWithdrawTitle"), t("projectWithdrawConfirm"), [
                        { text: t("cancel"), style: "cancel" },
                        {
                          text: t("projectWithdraw"),
                          onPress: () =>
                            void run(() =>
                              projectMutation(
                                `/api/me/projects/${project.id}/withdraw-submission`,
                                "POST",
                              ),
                            ),
                        },
                      ])
                    }
                  />
                ) : showSubmit ? (
                  <ActionTile
                    primary
                    icon="paperplane.fill"
                    label={t(submitted ? "projectResubmit" : "projectSubmit")}
                    disabled={
                      blocked || uploading !== null || !name.trim() || project.canSubmit === false
                    }
                    busy={busy}
                    onPress={() =>
                      void run(() =>
                        projectMutation(`/api/me/projects/${project.id}/submit`, "POST"),
                      )
                    }
                  />
                ) : null}
                {canEdit ? (
                  <>
                    <ActionTile
                      icon="trophy"
                      label={t("projectChallenges")}
                      accessibilityLabel={t("projectAddChallenge")}
                      disabled={!canEdit}
                      onPress={() =>
                        router.push({
                          pathname: "/projects/challenges",
                          params: { id: String(project.id) },
                        })
                      }
                    />
                    <ActionTile
                      icon="person.badge.plus"
                      label={t("projectTeam")}
                      accessibilityLabel={t("projectInvite")}
                      disabled={!canEdit || project.canInvite === false}
                      onPress={() =>
                        router.push({
                          pathname: "/projects/invite",
                          params: { id: String(project.id) },
                        })
                      }
                    />
                  </>
                ) : null}
                <CopyLinkButton
                  projectId={project.id}
                  submitted={project.submissionStatus === "submitted"}
                />
              </ActionTiles>
              <DynamicForm
                template={project.template}
                sections={project.sections}
                responses={draft.responses}
                readOnly={!canEdit}
                disabled={blocked || uploading !== null}
                files={files}
                uploading={uploading}
                onChange={draft.change}
                onUpload={(field) => void upload(field)}
              />
              <ProjectGithubLink
                projectId={project.id}
                repoUrl={project.githubUrl}
                locked={submitted || !canEdit}
              />
              {teamError ? <RequestFeedback error={teamError} onRetry={refreshTeam} /> : null}
              <ChallengeStates draftState project={project} chosen={chosen} />
              <OpenSection title={t("projectTeam")}>
                <ProjectMembers project={{ ...project, members }} />
              </OpenSection>
              {draft.state === "conflict" ? (
                <Section footer={t("projectConflict")}>
                  <ActionButton label={t("projectReload")} onPress={() => void reload()} />
                </Section>
              ) : draft.error ? (
                <RequestFeedback
                  error={draft.error}
                  onRetry={() => void draft.flush().catch(() => {})}
                />
              ) : null}
              {error ? (
                <RequestFeedback
                  error={error}
                  message={error.message === t("projectTooLarge") ? error.message : undefined}
                />
              ) : null}
              <OpenSection>
                <ActionButton
                  label={t("projectLeave")}
                  destructive
                  disabled={busy}
                  onPress={() =>
                    alert(t("projectLeave"), t("projectLeaveConfirm"), [
                      { text: t("cancel"), style: "cancel" },
                      {
                        text: t("projectLeave"),
                        style: "destructive",
                        onPress: () =>
                          void run(async () => {
                            await projectMutation(`/api/me/projects/${project.id}/leave`, "DELETE");
                            router.back();
                          }, false),
                      },
                    ])
                  }
                />
              </OpenSection>
            </View>
          </ScrollView>
        </ScrollEdgeMarker>
      </InkContext.Provider>
      {
        <ScrollBarTitle
          progress={progress}
          title={name.trim() || t("projectFields")}
          subtitle={t(state.key)}
          end={16}
          padded
          scrollY={scrollY}
          backdrop={<ProjectBackdrop uri={projectHero.uri} tone={state.tone} />}
          hero={<ProjectHero {...projectHero} tone={state.tone} />}
        />
      }
    </>
  );
}
