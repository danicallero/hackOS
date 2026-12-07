import { MAX_IMAGES_PER_FIELD, type TemplateField } from "@hackos/shared/forms";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { DynamicForm } from "@/components/dynamic-form";
import { EntryBackToolbar } from "@/components/header-back-button";
import {
  ActionButton,
  AndroidDetailHeader,
  InfoRow,
  Section,
  Separator,
  useAndroidDetailHeaderInset,
} from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectGithubLink, ProjectRepoRow } from "@/components/project-github";
import { FieldRow, GlassButton, NavRow } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { compressPhotoFile, PHOTO_MAX_BYTES, savePhotoWithin } from "@/lib/compress-photo";
import type { DiaryEntry } from "@/lib/diary";
import { formatEventTime } from "@/lib/event-time";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import { useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { useEditionList } from "@/lib/me-context";
import { safeBack } from "@/lib/navigation";
import {
  type NativeProject,
  type ProjectFile,
  parseNativeProject,
  projectMutation,
  settleProjectDrafts,
  trackProjectTask,
} from "@/lib/projects";
import { reportContent } from "@/lib/reports";
import { useProjectDraft } from "@/lib/use-project-draft";
import { EXPANDED_MAX_CONTENT_WIDTH } from "@/lib/window-size";
import { colors, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { SCREEN_TITLE } from "@/theme/screen-title";

/**
 * One project. As a route it owns its native header; `embedded` (the detail pane of a
 * two-pane Gallery) takes the project from props and leaves the host's header alone.
 */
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
  const { width } = useWindowDimensions();
  const largeTitle = Boolean(gallery) || width <= EXPANDED_MAX_CONTENT_WIDTH;
  const [project, setProject] = useState<NativeProject | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [epoch, setEpoch] = useState(0);
  const navigation = useNavigation();
  const { t: tr } = useLocale();
  const router = useRouter();
  // Android draws its own header (same as the activity detail) around the screen body.
  const androidHeader = process.env.EXPO_OS === "android" && !embedded;
  const androidHeaderInset = useAndroidDetailHeaderInset();
  useLayoutEffect(() => {
    if (androidHeader) navigation.setOptions({ headerShown: false });
  }, [androidHeader, navigation]);
  useEffect(() => {
    if (project && !embedded && !androidHeader)
      navigation.setOptions({
        title: project.name,
        headerLargeTitle: largeTitle,
        // The image wash starts at the top of the scroll content: an opaque bar would cut it off under the title.
        headerTransparent: true,
        headerTitleAlign: largeTitle ? undefined : "center",
        scrollEdgeEffects: largeTitle ? undefined : { top: "soft" },
        headerLargeTitleShadowVisible: false,
        headerShadowVisible: false,
      });
  }, [navigation, project, embedded, androidHeader, largeTitle]);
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
  // 403/404 are final for this audience; retrying cannot change the answer.
  const final = error instanceof ApiError && (error.status === 403 || error.status === 404);
  const body =
    error && (!project || final) ? (
      // Inside a ScrollView so the native header's inset keeps it below the bar.
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16 }}
      >
        <RequestFeedback error={error} onRetry={final ? undefined : () => void load()} />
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
      <AndroidDetailHeader
        title={project?.name ?? tr("projectFields")}
        onBack={() => safeBack(router, gallery ? "/projects/gallery" : "/(tabs)/queue")}
      />
      <View style={{ flex: 1, paddingTop: androidHeaderInset }}>{body}</View>
    </>
  );
}

/**
 * The scroll-edge marker belongs to iOS's native header; on Android it throws while mounting
 * ("[RNScreens] Failed to insert view"), which surfaced as "problem loading the project".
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
        hideEdges ? { top: "hidden", bottom: "hidden", left: "hidden", right: "hidden" } : undefined
      }
    >
      {children}
    </ScrollViewMarker>
  );
}

/** The first image of a project, whose colors wash its page hero (H18, H48). */
function useProjectHero(files: ProjectFile[] | undefined) {
  const dark = useColorScheme() === "dark";
  const first = files?.find((file) => file.mimeType.startsWith("image/"));
  const uri = first ? (first.thumbnailUrl ?? first.url) : null;
  return { dark, uri, foreground: useImageHeroForeground(uri, dark, NO_PHOTO_TINT) };
}

function ProjectHero({ dark, uri }: { dark: boolean; uri: string | null }) {
  return <ImageHero uri={uri} dark={dark} fallback={NO_PHOTO_TINT} testID="project-hero" />;
}

/** H18/H60: display only server-approved photos and published winner fields. */
export function ProjectReadView({
  project,
  onRefresh,
  titleHeader = false,
}: {
  project: NativeProject;
  onRefresh?: () => Promise<void>;
  /** The project's name as the first row of the scroll content (the detail pane of a two-pane Gallery). */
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
  return (
    <ScrollEdgeMarker hideEdges={titleHeader}>
      <ScrollView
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
          gap: 24,
          paddingVertical: 16,
          ...readable.content,
          paddingBottom: 32,
          paddingTop: titleHeader ? Math.max(16, headerHeight - 52) : 16,
        }}
        style={{ backgroundColor: colors.background }}
      >
        <ProjectHero {...projectHero} />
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
            retrying={refreshing}
          />
        ) : null}
        {titleHeader ? (
          <Text
            accessibilityRole="header"
            style={{ color: projectHero.foreground ?? colors.label, ...SCREEN_TITLE }}
          >
            {project.name}
          </Text>
        ) : null}
        {showEdition && project.edition ? (
          <Section>
            <InfoRow icon="calendar" label={t("projectEdition")} value={project.edition.name} />
          </Section>
        ) : null}
        {project.winners?.length ? (
          <Section>
            {project.winners.map((winner, index) => (
              <View key={`${winner.challengeId}:${winner.rank}`}>
                {index > 0 ? <Separator /> : null}
                <InfoRow
                  icon="trophy.fill"
                  label={t("projectWinner")}
                  value={winner.challengeTitle ?? String(winner.rank)}
                />
              </View>
            ))}
          </Section>
        ) : null}
        <DynamicForm
          template={project.template}
          sections={project.sections}
          responses={project.responses}
          readOnly
          files={project.files}
        />
        {project.githubUrl ? <ProjectRepoRow url={project.githubUrl} /> : null}
        <Section title={t("projectTeam")}>
          <ProjectMembers project={project} />
        </Section>
        {project.challenges.length ? (
          <Section
            title={t(project.challenges.length === 1 ? "projectChallenge" : "projectChallenges")}
          >
            {project.challenges.map((challenge, index) => (
              <View key={challenge.id}>
                {index > 0 ? <Separator /> : null}
                <NavRow
                  title={challenge.title}
                  onPress={() =>
                    router.push({
                      pathname: "/projects/challenge",
                      params: { challengeId: String(challenge.id) },
                    })
                  }
                />
              </View>
            ))}
          </Section>
        ) : null}
        {project.isMember ? null : (
          <Section>
            <ActionButton
              label={t("reportContent")}
              icon="flag"
              destructive
              onPress={() => reportContent({ projectId: project.id }, t)}
            />
          </Section>
        )}
      </ScrollView>
    </ScrollEdgeMarker>
  );
}

/** The people in the reader's contacts whose profile can be opened (#935). */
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
          {index > 0 ? <Separator inset={72} /> : null}
          <PressableFeedback
            feedback="opacity"
            disabled={!contacts.has(member.userId)}
            accessibilityRole={contacts.has(member.userId) ? "button" : undefined}
            onPress={() => router.push(`/people/${member.userId}`)}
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
            <Text style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}>
              {member.name}
            </Text>
            {member.status && member.status !== "active" ? (
              <Text style={{ color: colors.secondaryLabel, fontSize: type.subhead.fontSize }}>
                {t(member.status === "invited" ? "projectInvited" : "projectDeclined")}
              </Text>
            ) : null}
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

/** Inset-group action row with a leading plus, as Contacts' "add phone". */
function AddRow({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: 12,
        minHeight: 50,
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: 16,
      }}
    >
      <SymbolView name="plus.circle.fill" tintColor={colors.accent} size={22} accessible={false} />
      <Text style={{ color: colors.accent, flex: 1, fontSize: type.body.fontSize }}>{label}</Text>
    </PressableFeedback>
  );
}

const PHOTO_EDGE = 2048;

/** H16: system photo picker; every photo leaves the device as a JPEG within the cap. */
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
  // A project that cannot be (re)submitted shows no action instead of a dead one.
  const showSubmit = Boolean(project.canWithdraw) || (canEdit && project.canSubmit !== false);
  // The challenge and invite sheets change the project: refresh when returning.
  const refreshTeam = useCallback(() => {
    void apiFetch<NativeProject>(`/api/me/projects/${project.id}`)
      .then((fresh) => {
        setChosen((current) => fresh.challenges ?? current);
        setMembers((current) => fresh.members ?? current);
      })
      .catch(() => {});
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
      const limit = Math.min((field.max_file_size_mb ?? 5) * 1024 * 1024, PHOTO_MAX_BYTES);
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
            setFiles((existing) => [...existing, result]);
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
  const saveCaption = !canEdit
    ? t("projectLocked")
    : t(
        draft.state === "saved"
          ? "projectSaved"
          : draft.state === "saving"
            ? "projectSaving"
            : "projectUnsaved",
      );
  return (
    <>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void pullRefresh()} />
        }
        contentContainerStyle={{
          paddingVertical: 16,
          paddingBottom: showSubmit ? 96 + insets.bottom : Math.max(32, insets.bottom + 16),
        }}
      >
        <ProjectHero {...projectHero} />
        <View style={{ ...readable.content, gap: 24 }}>
          <Section
            footer={
              deadline ? `${saveCaption} · ${t("projectDeadline")}: ${deadline}` : saveCaption
            }
          >
            <FieldRow label={t("projectName")}>
              <TextInput
                accessibilityLabel={t("projectName")}
                value={name}
                onChangeText={setName}
                onEndEditing={() => void saveName(name).catch((cause) => setError(cause as Error))}
                editable={!blocked}
                returnKeyType="done"
                hitSlop={{ top: 8, bottom: 8 }}
                style={{
                  color: colors.label,
                  fontSize: type.body.fontSize,
                  minHeight: 28,
                  padding: 0,
                }}
              />
            </FieldRow>
          </Section>
          <DynamicForm
            template={project.template}
            sections={project.sections}
            responses={draft.responses}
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
          <Section
            title={t(project.challenges.length === 1 ? "projectChallenge" : "projectChallenges")}
          >
            {chosen.map((challenge) => (
              <View key={challenge.id}>
                <NavRow
                  title={challenge.title}
                  value={challenge.mandatory ? t("projectRequired") : undefined}
                  onPress={() =>
                    router.push({
                      pathname: "/projects/challenge",
                      params: { challengeId: String(challenge.id) },
                    })
                  }
                />
                <Separator />
              </View>
            ))}
            <AddRow
              label={t("projectAddChallenge")}
              disabled={!canEdit}
              onPress={() =>
                router.push({
                  pathname: "/projects/challenges",
                  params: { id: String(project.id) },
                })
              }
            />
          </Section>
          <Section title={t("projectTeam")}>
            <ProjectMembers project={{ ...project, members }} />
            <Separator />
            <AddRow
              label={t("projectInvite")}
              disabled={!canEdit || project.canInvite === false}
              onPress={() =>
                router.push({ pathname: "/projects/invite", params: { id: String(project.id) } })
              }
            />
          </Section>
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
          <Section>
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
          </Section>
        </View>
      </ScrollView>
      {showSubmit ? (
        <View
          pointerEvents="box-none"
          style={{
            bottom: Math.max(insets.bottom, 12),
            left: 16,
            position: "absolute",
            right: 16,
          }}
        >
          {project.canWithdraw ? (
            <GlassButton
              label={t("projectWithdraw")}
              prominent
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
          ) : (
            <GlassButton
              label={t(submitted ? "projectResubmit" : "projectSubmit")}
              prominent
              disabled={
                blocked || uploading !== null || !name.trim() || project.canSubmit === false
              }
              busy={busy}
              onPress={() =>
                void run(() => projectMutation(`/api/me/projects/${project.id}/submit`, "POST"))
              }
            />
          )}
        </View>
      ) : null}
    </>
  );
}
