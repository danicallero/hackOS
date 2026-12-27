import { fieldUploadMaxMb, MAX_IMAGES_PER_FIELD, type TemplateField } from "@hackos/shared/forms";
import { resolveRoom } from "@hackos/shared/localized-text";
import { hiddenPlacesText, withReadAt } from "@hackos/shared/queue-ladder";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { ActionTile, ActionTiles } from "@/components/action-tile";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { useCopyLinkTile } from "@/components/copy-link-button";
import { DetailBar, DetailHeading, DetailPage, DetailSkeleton } from "@/components/detail-page";
import { DynamicForm } from "@/components/dynamic-form";
import { GlassBackdrop } from "@/components/glass-backdrop";
import { ActionButton, InfoRow, Section, SectionFooter, Separator } from "@/components/native-ui";
import { PANE_NAME_DROP, usePageTop } from "@/components/page-title";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProjectGithubLink } from "@/components/project-github";
import { ProjectJudgingWish } from "@/components/project-judging-wish";
import {
  LockedMark,
  OpenSection,
  ProjectBackdrop,
  ProjectMeshHero,
  ProjectStatus,
  StateMark,
  TeamStack,
  WashInk,
} from "@/components/project-ui";
import { QueuePlaceTile } from "@/components/queue-place";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialGlyph } from "@/components/social-glyph";
import { SymbolView } from "@/components/symbol";
import { TitleInput } from "@/components/title-input";
import { TitleLine } from "@/components/title-line";
import { useColorScheme } from "@/components/useColorScheme";
import { WinnerPlaques } from "@/components/winner-card";
import { WinnerMedal } from "@/components/winner-medal";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import { compressPhotoFile, savePhotoWithin } from "@/lib/compress-photo";
import type { DiaryEntry } from "@/lib/diary";
import { eventMoment, formatEventTime } from "@/lib/event-time";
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
  projectStateOf,
  queueEntryOf,
  queuePlaceOf,
  queueStatusOf,
  settleProjectDrafts,
  trackProjectTask,
} from "@/lib/projects";
import { reportContent } from "@/lib/reports";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useProjectDraft } from "@/lib/use-project-draft";
import { useQueueChanges } from "@/lib/use-queue-changes";
import { useRead } from "@/lib/use-read";
import { useWaitClock } from "@/lib/use-wait-clock";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, isAccessibilityTextSize, MIN_TARGET, space, type } from "@/theme";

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
      setError(toError(cause));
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
          .catch((cause) => setError(toError(cause)));
      }, 15000);
      return () => clearInterval(timer);
    }, [gallery, refresh]),
  );
  const pane = { top: usePageTop() + PANE_NAME_DROP, paddingRight: 0, bleedRight: 0 };
  // A refusal answers the same on every retry.
  const final = error !== null && !isTransientError(error);
  const notice = error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null;
  return (
    <GlassBackdrop>
      {embedded ? null : (
        <DetailBar
          fallback={gallery ? "/projects/gallery" : "/(tabs)/queue"}
          title={project?.name}
        />
      )}
      {!project || final ? (
        <DetailPage padded pane={embedded ? pane : undefined} backdrop={null} hero={null}>
          {notice ?? <DetailSkeleton testID="project-skeleton" />}
        </DetailPage>
      ) : gallery ? (
        <ProjectReadView
          project={project}
          onRefresh={refresh}
          notice={notice}
          titleHeader={embedded}
        />
      ) : (
        <ProjectEditor key={`${id}:${epoch}`} project={project} reload={refresh} notice={notice} />
      )}
    </GlassBackdrop>
  );
}

class FileTooLargeError extends Error {}

const isTooLarge = (cause: unknown) =>
  cause instanceof FileTooLargeError || (cause instanceof ApiError && cause.status === 413);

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
  notice,
  titleHeader = false,
}: {
  project: NativeProject;
  onRefresh?: () => Promise<void>;
  notice?: ReactNode;
  titleHeader?: boolean;
}) {
  const { t } = useLocale();
  const showEdition = useEditionList().length > 1;
  const router = useRouter();
  const pageTop = usePageTop();
  const side = useSideInsets();
  const copyLink = useCopyLinkTile(project.id, project.submissionStatus === "submitted");
  const [refreshError, setRefreshError] = useState<Error | null>(null);
  const pullRefresh = async () => {
    if (!onRefresh) return;
    try {
      await onRefresh();
      setRefreshError(null);
    } catch (cause) {
      setRefreshError(toError(cause));
    }
  };
  const projectHero = useProjectHero(project.files);
  const state = projectStateOf(project);
  // H18: like the web record, only members whose public profile shares their name.
  const named = project.members.filter((member) => member.name);
  return (
    <WashInk>
      <DetailPage
        testID="project-detail"
        title={project.name}
        subtitle={t(state.key)}
        padded
        pane={
          titleHeader
            ? {
                top: pageTop + PANE_NAME_DROP,
                paddingRight: side.right,
                bleedRight: side.right,
              }
            : undefined
        }
        backdrop={<ProjectBackdrop uri={projectHero.uri} tone={state.tone} />}
        hero={<ProjectHero {...projectHero} tone={state.tone} />}
        onRefresh={onRefresh ? pullRefresh : undefined}
      >
        {notice}
        {refreshError ? (
          <RequestFeedback error={refreshError} onRetry={() => void pullRefresh()} />
        ) : null}
        <DetailHeading title={project.name} color={projectHero.foreground}>
          <StateMark label={t(state.key)} tone={state.tone} size="subhead" />
        </DetailHeading>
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
          {copyLink}
        </ActionTiles>
        {showEdition && project.edition ? (
          <OpenSection>
            <InfoRow icon="calendar" label={t("projectEdition")} value={project.edition.name} />
          </OpenSection>
        ) : null}
        <WinnerPlaques project={project} />
        <DynamicForm
          template={project.template}
          sections={project.sections}
          responses={project.responses}
          readOnly
          files={project.files}
        />
        {named.length > 0 ? (
          <OpenSection title={t("projectTeam")}>
            <ProjectMembers project={{ ...project, members: named }} />
          </OpenSection>
        ) : null}
        <ChallengeStates project={project} chosen={project.challenges} />
      </DetailPage>
    </WashInk>
  );
}

function ChallengeStates({
  project,
  chosen,
  wish = false,
}: {
  project: NativeProject;
  chosen: NativeProject["challenges"];
  /** The hour the team would like, as the last row. */
  wish?: boolean;
}) {
  const { t, language } = useLocale();
  const at = useWaitClock();
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const router = useRouter();
  // The same endpoint My queue reads: it knows the room a presentation was called to.
  const [entries, setEntries] = useState<ProjectQueueEntry[]>([]);
  const readEntries = useCallback(() => apiFetch<ProjectQueueEntry[]>("/api/queue/me"), []);
  const queueRead = useRead(project.isMember ? readEntries : null, (result) =>
    setEntries(Array.isArray(result) ? withReadAt(result) : []),
  );
  useQueueChanges(project.isMember ? queueRead.retry : null);
  const hidden = entries.find((entry) => entry.repoId === project.id && entry.hidden)?.hidden;
  // Before the judging starts a row is only its challenge: the note under the list says the rest.
  const anyMandatory = chosen.some((challenge) => challenge.mandatory);
  if (!chosen.length)
    return wish ? (
      <OpenSection>
        <ProjectJudgingWish first project={project} />
      </OpenSection>
    ) : null;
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
        const position = entry ? entry.position : presentation?.position;
        const live =
          status && (status !== "waiting" || position != null)
            ? {
                status,
                position,
                etaMinutes: entry?.etaMinutes,
                readAt: entry?.readAt,
                room: entry?.room && resolveRoom(entry.room, language),
              }
            : null;
        const place = live && !won ? queuePlaceOf(live, at, t) : null;
        const label = won ? t("projectWinner") : live ? queueStatusOf(live, at, t).label : null;
        // The tile already shows the place.
        const caption = place?.etaAtTime ?? label;
        return (
          <View key={challenge.id}>
            {index > 0 ? <Separator trailingInset={space.lg} /> : null}
            <PressableFeedback
              feedback="row"
              accessibilityRole="button"
              accessibilityLabel={[challenge.title, label].filter(Boolean).join(", ")}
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
              {won ? (
                <WinnerMedal size={MIN_TARGET} />
              ) : place ? (
                <QueuePlaceTile place={place} />
              ) : null}
              <TitleLine
                gap={space.md}
                style={{ flex: 1 }}
                trailing={
                  accessibilityText ? (
                    challenge.mandatory ? (
                      <Text style={[type.footnote, { color: colors.washSecondaryLabel }]}>
                        {t("projectRequired")}
                      </Text>
                    ) : null
                  ) : !anyMandatory ? null : (
                    <Text
                      style={[
                        type.footnote,
                        { color: colors.washSecondaryLabel, minWidth: 64, textAlign: "right" },
                      ]}
                    >
                      {challenge.mandatory ? t("projectRequired") : ""}
                    </Text>
                  )
                }
              >
                <View style={{ gap: space.hair }}>
                  <Text style={[type.body, { color: colors.label }]}>{challenge.title}</Text>
                  {caption ? (
                    <Text numberOfLines={1} style={[type.subhead, { color: colors.label }]}>
                      {caption}
                    </Text>
                  ) : null}
                </View>
              </TitleLine>
              <SymbolView
                accessible={false}
                name="chevron.right"
                size={12}
                tintColor={colors.washTertiaryLabel}
              />
            </PressableFeedback>
          </View>
        );
      })}
      {wish ? <ProjectJudgingWish project={project} /> : null}
      {hidden ? (
        <SectionFooter color={colors.washSecondaryLabel} testID="queue-hidden">
          {hiddenPlacesText(hidden, t, eventMoment(language))}
        </SectionFooter>
      ) : null}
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
      setError(toError(cause));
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
                  <Text
                    style={{ color: colors.washSecondaryLabel, fontSize: type.subhead.fontSize }}
                  >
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
                tintColor={colors.washTertiaryLabel}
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
  notice,
}: {
  project: NativeProject;
  reload: () => Promise<void>;
  notice?: ReactNode;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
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
      await apiMutation(`/api/me/projects/${project.id}`, { name: trimmed }, "PATCH");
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
  const copyLink = useCopyLinkTile(project.id, submitted);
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
      .catch((cause) => setTeamError(toError(cause)));
  }, [project.id]);
  useFocusEffect(refreshTeam);
  const failed = (cause: unknown, retry?: () => void) =>
    showFailure(
      cause,
      isTooLarge(cause) ? t("projectTooLarge") : apiErrorText(cause, t, t("changesNotSaved")),
      retry,
    );
  async function run(action: () => Promise<unknown>, refresh = true) {
    setBusy(true);
    try {
      // Retry runs this again: it must save the name on screen, not the one that failed (#2120).
      const current = latest.current;
      setNameMissing(!current.name.trim());
      await current.draft.flush();
      await current.saveName(current.name);
      await action();
      if (refresh) await reload();
    } catch (cause) {
      failed(cause, () => void run(action, refresh));
    } finally {
      setBusy(false);
    }
  }
  async function pullRefresh() {
    setError(null);
    try {
      // Pending edits land first, so the reload cannot discard them.
      await draft.flush();
      await saveName(name);
      await reload();
    } catch (cause) {
      setError(toError(cause));
    }
  }
  async function upload(field: TemplateField) {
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
            if (file.size && file.size > limit) throw new FileTooLargeError();
            const body = new FormData();
            // H16/H20: Expo fetch serializes File bytes; legacy React Native uri parts are unsupported.
            body.append("file", file, part.name);
            const result = await apiFetch<ProjectFile>(
              `/api/me/projects/${project.id}/uploads?fieldKey=${encodeURIComponent(field.key)}`,
              // One key per file: several photos share the same path and empty body signature.
              { method: "POST", body, headers: { "Idempotency-Key": createIdempotencyKey() } },
            );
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
      failed(cause);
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
    ? t("projectEditingClosed")
    : draft.state === "saved"
      ? t("projectSaved")
      : draft.state === "saving"
        ? t("projectSaving")
        : t("projectUnsaved");
  return (
    <WashInk>
      <DetailPage
        testID="project-editor"
        title={name.trim() || t("projectFields")}
        subtitle={t(state.key)}
        padded
        backdrop={<ProjectBackdrop uri={projectHero.uri} tone={state.tone} />}
        hero={<ProjectHero {...projectHero} tone={state.tone} />}
        onRefresh={pullRefresh}
        form
      >
        {notice}
        {state.art ? (
          <ProjectStatus
            art={state.art}
            label={t(state.key)}
            detail={
              project.submittedAt
                ? formatEventTime(project.submittedAt, language, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : undefined
            }
            locked={canEdit ? undefined : saveCaption}
          />
        ) : null}
        <DetailHeading
          kicker={
            state.art && !canEdit ? null : (
              <View
                style={{
                  alignItems: "center",
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: space.md,
                  justifyContent: "space-between",
                }}
              >
                {state.art ? (
                  <View />
                ) : (
                  <StateMark label={t(state.key)} tone={state.tone} size="subhead" />
                )}
                {canEdit ? (
                  <Text style={[type.footnote, { color: colors.washSecondaryLabel }]}>
                    {saveCaption}
                  </Text>
                ) : (
                  <LockedMark label={saveCaption} />
                )}
              </View>
            )
          }
          field={
            <>
              <TitleInput
                accessibilityLabel={t("projectName")}
                value={name}
                onChangeText={(next) => {
                  setName(next);
                  setNameMissing(false);
                }}
                onSubmitEditing={() => {
                  setNameMissing(!name.trim());
                  void saveName(name).catch(failed);
                }}
                submitBehavior="blurAndSubmit"
                editable={!blocked}
                multiline
                placeholder={t("projectName")}
                returnKeyType="done"
                scrollEnabled={false}
                style={{ color: colors.label, padding: 0 }}
              />
              {nameMissing ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.destructiveText, fontSize: type.footnote.fontSize }}
                >
                  {t("projectRequired")}
                </Text>
              ) : null}
            </>
          }
        >
          {deadline ? (
            <OpenSection>
              <InfoRow icon="clock" label={t("projectDeadline")} value={deadline} />
            </OpenSection>
          ) : null}
        </DetailHeading>
        <ActionTiles>
          {project.canWithdraw ? (
            <ActionTile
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
                        apiMutation(`/api/me/projects/${project.id}/withdraw-submission`),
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
              onPress={() => void run(() => apiMutation(`/api/me/projects/${project.id}/submit`))}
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
          {copyLink}
        </ActionTiles>
        <WinnerPlaques project={project} />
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
        <ChallengeStates wish project={project} chosen={chosen} />
        <OpenSection title={t("projectTeam")}>
          <ProjectMembers project={{ ...project, members }} />
        </OpenSection>
        {draft.state === "conflict" ? (
          <Section footer={t("projectConflict")}>
            <ActionButton label={t("projectReload")} onPress={() => void reload()} />
          </Section>
        ) : draft.error ? (
          <RequestFeedback error={draft.error} onRetry={() => void draft.flush().catch(() => {})} />
        ) : null}
        {error ? <RequestFeedback error={error} onRetry={() => void pullRefresh()} /> : null}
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
                      await apiMutation(
                        `/api/me/projects/${project.id}/leave`,
                        undefined,
                        "DELETE",
                      );
                      router.back();
                    }, false),
                },
              ])
            }
          />
        </OpenSection>
      </DetailPage>
    </WashInk>
  );
}
