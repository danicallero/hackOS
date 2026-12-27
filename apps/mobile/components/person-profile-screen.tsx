import { useLocalSearchParams, usePreventZoomTransitionDismissal, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityLinkSection } from "@/components/activity-link-rows";
import { ImageBackdrop, useImageHeroForeground } from "@/components/ambient-hero";
import { useCvViewer } from "@/components/cv-viewer";
import { DiaryNoteEditor } from "@/components/diary-note-editor";
import { FavouriteStar } from "@/components/favourite-star";
import { FloatingBackButton } from "@/components/floating-back-button";
import { InkContext, useWashInk } from "@/components/form-ink";
import { GlassBackdrop, GlassBackdropContent } from "@/components/glass-backdrop";
import { AvailabilityOverview } from "@/components/help-desk/availability-timeline";
import { HelperCompany, HelperPresence } from "@/components/help-desk/rows";
import { safeBack, useBackMenuTitle } from "@/components/navigation";
import {
  PageRow,
  PageSection,
  ProminentSectionsProvider,
  SectionTitle,
} from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProfileCard } from "@/components/profile-card";
import { BareAction, QuietAction } from "@/components/profile-facts";
import { ProfilePage, useProfilePage } from "@/components/profile-page";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RolePill, rolePillWidth } from "@/components/role-pill";
import { ScreenState } from "@/components/screen-state";
import { SideBleed } from "@/components/side-bleed";
import {
  RevealView,
  SkeletonGroup,
  SkeletonProfileHeader,
  SkeletonSection,
} from "@/components/skeleton";
import { StatusBarRoom } from "@/components/status-bar-room";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import type { DiaryEntry } from "@/lib/diary";
import type { DirectoryEntry } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import { type HelperDetail, overviewDays } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { mascotBackgroundRgb } from "@/lib/mascot-avatar";
import {
  type PersonSeed,
  personSeed,
  requesterSeed,
  seedCompanies,
  seedPeople,
} from "@/lib/profile-seed";
import { reportContent } from "@/lib/reports";
import { iconForRole } from "@/lib/role-filters";
import { useRouterTabBarBottomInset } from "@/lib/router-tabs-inset";
import { showFailure } from "@/lib/show-failure";
import { useSideRegion } from "@/lib/side-region";
import { isPadIdiom } from "@/lib/tabs";
import { toError } from "@/lib/to-error";
import { useBarTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { ACCOUNT_WALLET_BUTTON_INSET, accountAvatarDrop } from "@/lib/wallet-reveal";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

const BACK_ROOM = 16 + 44 + 8;
const EDGE_SWIPE_WIDTH = 32;

/**
 * H55: with a photo, only the edge swipe closes, since the downward drag opens the photo. Bounds
 * wait for the mount: expo-router drops bounds given before the transition registers.
 */
function PhotoPullDismissal({ hasPhoto }: { hasPhoto: boolean }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  usePreventZoomTransitionDismissal(
    mounted && hasPhoto ? { unstable_dismissalBoundsRect: { maxX: EDGE_SWIPE_WIDTH } } : undefined,
  );
  return null;
}

const notFound = () => new ApiError("Person not found", 404, "not_found");
const profileUserId = (value: DirectoryEntry | HelperDetail<DirectoryEntry>) =>
  "profile" in value ? value.profile.userId : value.userId;
const seedEntry = (seed: PersonSeed): DirectoryEntry => ({
  userId: seed.userId,
  displayName: seed.displayName,
  photoUrl: seed.photoUrl,
  headline: seed.headline ?? null,
  bio: null,
  locationNote: null,
  socials: [],
  cvUrl: null,
  projects: [],
  challenges: [],
});

const PREVIEW_ENTRY = { starred: false, note: null } as DiaryEntry;

type State =
  | { status: "loading" }
  | { status: "ready"; person: DirectoryEntry; helper: HelperDetail<DirectoryEntry> | null }
  | { status: "missing" }
  | { status: "error"; error: Error };

export function PersonProfileScreen(props: ComponentProps<typeof PersonProfile>) {
  return (
    <StatusBarRoom>
      <PersonProfile {...props} />
    </StatusBarRoom>
  );
}

/**
 * #934, #935: no Save here, people enter the diary only by a badge scan. The API answers 404 for
 * both a hidden and a forbidden profile.
 */
function PersonProfile({
  source = "diary",
  preview,
}: {
  source?: "diary" | "helpDesk" | "requester";
  preview?: { person: DirectoryEntry; onClose: () => void };
} = {}) {
  const avatarSize = isPadIdiom() ? 144 : 112;
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = preview ? preview.person.userId : Number(id);
  const router = useRouter();
  const { t, language } = useLocale();
  const readable = useParticipantLayout("detail");
  const side = useSideInsets();
  const barTop = useBarTop();
  const sideRegion = useSideRegion();
  const dark = useColorScheme() === "dark";
  const ink = useWashInk();
  const insets = useSafeAreaInsets();
  const tabBarBottomInset = useRouterTabBarBottomInset();
  const window = useWindowDimensions();
  const previewed = preview?.person;
  const [loaded, setLoaded] = useState<State>({ status: "loading" });
  const state: State = previewed ? { status: "ready", person: previewed, helper: null } : loaded;
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [saved, setEntry] = useState<DiaryEntry | null>(null);
  // A scan adds the person to the reader's contacts, with its star and note.
  const entry = previewed ? PREVIEW_ENTRY : saved;
  const [busy, setBusy] = useState<"star" | "remove" | "note" | null>(null);
  const cv = useCvViewer();
  const [editingNote, setEditingNote] = useState(false);
  const requestId = useRef(0);
  // Opened without a scan (a speaker or representative), there is no CV, star or note.
  const showCv =
    source !== "diary" || entry !== null || (state.status === "ready" && !!state.helper);
  const usesCustomAndroidHeader = process.env.EXPO_OS === "android";
  // The zoom transition's canceled swipe-to-dismiss leaves the native back
  // button hidden, so these screens always draw their own glass circle.
  const floatingBack = usesCustomAndroidHeader || !router.canGoBack();

  // What the list that opened this page already knew (memory only, #935): the
  // header draws from it on the first frame while the rest loads.
  const seed = useMemo(
    () => (source === "requester" ? requesterSeed(userId) : personSeed(userId)),
    [source, userId],
  );

  const load = useCallback(async () => {
    const request = ++requestId.current;
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      setLoaded({ status: "missing" });
      return;
    }
    let personId = userId;
    setLoadError(null);
    const diary = apiFetch<{ items: DiaryEntry[] }>("/api/me/diary").catch((cause) => {
      if (request === requestId.current) {
        setLoadError(toError(cause));
      }
      return null;
    });
    // H63: the same person reads the same from a contact, an activity or a request, so where the
    // help desk would show this reader their helper profile, it joins in. A refusal means this
    // reader has no helper view of them.
    // Its failure is reported beside the profile, which does not wait on it to be shown.
    const readHelper = (id: number) =>
      apiFetch<HelperDetail<DirectoryEntry>>(`/api/helpdesk/helpers/${id}`).catch((cause) => {
        const refused = cause instanceof ApiError && (cause.status === 403 || cause.status === 404);
        if (!refused && request === requestId.current) {
          setLoadError(toError(cause));
        }
        return null;
      });
    const alongside = source === "helpDesk" || source === "requester" ? null : readHelper(userId);
    try {
      // H63–H64: Help desk profiles resolve through the consent-scoped endpoints.
      const value =
        source === "helpDesk"
          ? await apiFetch<HelperDetail<DirectoryEntry>>(`/api/helpdesk/helpers/${userId}`)
          : source === "requester"
            ? await apiFetch<{ requesterProfile: DirectoryEntry | null }>(
                `/api/helpdesk/requests/${userId}`,
              ).then((request) => request.requesterProfile ?? Promise.reject(notFound()))
            : await apiFetch<DirectoryEntry>(`/api/directory/${userId}`);
      if (request !== requestId.current) return;
      personId = profileUserId(value);
      if ("profile" in value) {
        setLoaded({ status: "ready", person: value.profile, helper: value });
      } else {
        const helper =
          source === "requester" ? await readHelper(personId) : ((await alongside) ?? null);
        if (request !== requestId.current) return;
        setLoaded({
          status: "ready",
          person: helper?.profile
            ? { ...helper.profile, ...value, cvUrl: value.cvUrl ?? helper.profile.cvUrl }
            : value,
          helper,
        });
      }
    } catch (cause) {
      if (request !== requestId.current) return;
      if (cause instanceof ApiError && (cause.status === 404 || cause.status === 403)) {
        const helper = await alongside;
        if (request !== requestId.current) return;
        setLoaded(
          helper?.profile
            ? { status: "ready", person: helper.profile, helper }
            : { status: "missing" },
        );
      } else {
        const error = toError(cause);
        setLoadError(error);
        setLoaded((current) => (current.status === "ready" ? current : { status: "error", error }));
      }
    }

    const entries = await diary;
    if (entries && request === requestId.current) {
      setEntry(
        entries.items.find((item) => item.kind === "person" && item.person?.userId === personId) ??
          null,
      );
    }
  }, [userId, source]);

  const isPreview = previewed !== undefined;
  useEffect(() => {
    if (isPreview) return;
    setLoaded({ status: "loading" });
    setEntry(null);
    setLoadError(null);
    void load();
  }, [load, isPreview]);

  async function onRefresh() {
    await load();
  }

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch (cause) {
      void haptic("error");
      showFailure(cause, t("diaryActionError"), () => void run(kind, action));
    } finally {
      setBusy(null);
    }
  }

  function patch(body: { starred?: boolean; note?: string }, kind: "star" | "note") {
    if (!entry) return;
    void run(kind, async () => {
      const updated = await apiFetch<DiaryEntry>(`/api/me/diary/${entry.id}`, {
        method: "PATCH",
        ...jsonBody(body),
      });
      setEntry(updated);
      void haptic("selection");
    });
  }

  function confirmRemove() {
    if (!entry) return;
    alert(t("diaryRemoveTitle"), t("diaryRemoveBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("remove"),
        style: "destructive",
        onPress: () =>
          void run("remove", async () => {
            await apiFetch(`/api/me/diary/${entry.id}`, {
              method: "DELETE",
            });
            setEntry(null);
            // Only people in the diary have a profile here; saving again
            // takes a new scan, so there is nothing left to show.
            safeBack(router, "/");
          }),
      },
    ]);
  }

  const goBack = () => (preview ? preview.onClose() : safeBack(router, "/"));
  const person = state.status === "ready" ? state.person : null;
  const helper = state.status === "ready" ? state.helper : null;
  const shown =
    person ??
    (seed && (state.status === "loading" || state.status === "error") ? seedEntry(seed) : null);
  useBackMenuTitle(shown?.displayName);
  // The loaded profile carries the role; the seed stands in for it until the helper loads (H61).
  const roleName =
    helper?.visibleRoleName ??
    person?.roleName ??
    (person || source !== "helpDesk" ? null : seed?.roleName);
  const roleRoom = window.width - side.left - side.right - BACK_ROOM - ACCOUNT_WALLET_BUTTON_INSET;
  const roleWidth = roleName ? Math.min(rolePillWidth(roleName, window.fontScale), roleRoom) : 0;
  // H55: the profile page as Account's: the pull that opens the photo is also its refresh.
  const page = useProfilePage({
    avatarSize,
    // The avatar moves below the bar's keys where they would touch it, as Account's (H61).
    drop: accountAvatarDrop({
      contentWidth: window.width - side.left - side.right,
      avatarSize,
      buttonWidth: Math.max(MIN_TARGET, roleWidth),
    }),
    barCentreY: barTop + 22,
    hasStatus: Boolean(shown?.headline),
    onExpand: () => void onRefresh(),
  });
  // H8: it leaves with the header, so the docked name keeps the whole bar, and gives way to the photo.
  const { expand, offset } = page;
  const roleMotion = useAnimatedStyle(() => ({
    opacity: 1 - expand.value,
    transform: [{ translateY: -Math.max(0, offset.value) }],
  }));
  // H44/H48
  const noPhotoTint = mascotBackgroundRgb(shown?.userId, shown?.displayName);
  const nameColor = useImageHeroForeground(shown?.photoUrl, dark, noPhotoTint);

  // Reopening this person, or a company listed here, starts from what is known now.
  useEffect(() => {
    if (!person) return;
    seedPeople([
      {
        userId: person.userId,
        displayName: person.displayName,
        photoUrl: person.photoUrl,
        headline: person.headline,
      },
    ]);
    seedCompanies(person.enterprises ?? []);
  }, [person]);

  const content = (
    <View style={{ gap: space.xl, ...readable.content }}>
      {loadError && state.status === "ready" ? (
        <RequestFeedback error={loadError} onRetry={() => load()} />
      ) : null}
      {state.status === "missing" ? (
        <ScreenState icon="person.crop.circle" title={t("directoryPersonNotFound")} />
      ) : !shown ? (
        state.status === "error" ? (
          <RequestFeedback error={state.error} onRetry={() => load()} />
        ) : (
          // Opened without a list behind it (a deep link): the page's shape, not a spinner.
          <SkeletonGroup testID="person-profile-skeleton">
            <SkeletonProfileHeader size={avatarSize} />
            <SkeletonSection rows={3} />
            <SkeletonSection title rows={2} />
          </SkeletonGroup>
        )
      ) : (
        <>
          <ProfileCard
            placeholder={
              person ? undefined : state.status === "error" ? (
                // Keep the header the list gave us; only the rest failed.
                <RequestFeedback
                  error={state.error}
                  message={t("profileRestError")}
                  onRetry={() => load()}
                />
              ) : (
                <SkeletonGroup testID="person-profile-skeleton">
                  <SkeletonSection rows={3} />
                  <SkeletonSection title rows={2} />
                </SkeletonGroup>
              )
            }
            revealBody
            beforeCategories={
              person &&
              helper?.affiliation &&
              !(person.enterprises ?? []).some((company) => company.name === helper.affiliation) ? (
                <HelperCompany helper={helper} />
              ) : undefined
            }
            data={shown}
            nameColor={nameColor}
            onImageHero={Boolean(shown?.photoUrl)}
            pageHeader
            avatar={null}
            cv={
              person?.cvUrl && showCv
                ? {
                    busy: cv.opening,
                    onPress: () => {
                      if (person.cvUrl) cv.open(person.displayName, person.cvUrl);
                    },
                  }
                : undefined
            }
            identityTrailing={
              entry ? (
                <>
                  <BareAction
                    label={t(entry.starred ? "diaryUnfavourite" : "diaryFavourite")}
                    selected={entry.starred}
                    busy={busy === "star"}
                    onPress={() => preview || patch({ starred: !entry.starred }, "star")}
                  >
                    <FavouriteStar on={entry.starred} size={22} />
                  </BareAction>
                  <PressableFeedback
                    feedback="opacity"
                    accessibilityRole="button"
                    accessibilityLabel={t(entry.note ? "diaryEditNote" : "diaryNote")}
                    accessibilityState={{ busy: busy === "note", disabled: busy === "note" }}
                    disabled={busy === "note"}
                    onPress={() => preview || setEditingNote(true)}
                    style={{
                      alignItems: "center",
                      flexDirection: "row",
                      gap: space.xs,
                      minHeight: MIN_TARGET,
                      paddingHorizontal: 11,
                    }}
                  >
                    <SymbolView
                      accessible={false}
                      name={entry.note ? "note.text" : "square.and.pencil"}
                      size={20}
                      tintColor={colors.washSecondaryLabel}
                    />
                    <Text
                      style={{
                        ...type.subhead,
                        color: colors.washSecondaryLabel,
                        fontWeight: "600",
                      }}
                    >
                      {t("diaryNote")}
                    </Text>
                  </PressableFeedback>
                </>
              ) : undefined
            }
            afterBio={
              <>
                {(person?.enterprises ?? []).length > 0 ? (
                  <PageSection title={t("scheduleCompanies")}>
                    {(person?.enterprises ?? []).map((company) => (
                      <PageRow
                        key={company.id}
                        title={company.name}
                        href={`/companies/${company.id}`}
                        leading={
                          <PersonAvatar
                            size={MIN_TARGET}
                            name={company.name}
                            uri={company.logoUrl}
                            kind="sponsor"
                          />
                        }
                      />
                    ))}
                  </PageSection>
                ) : null}

                <ActivityLinkSection
                  title={t((person?.activities?.length ?? 0) === 1 ? "personTalk" : "personTalks")}
                  items={person?.activities ?? []}
                />

                {helper ? (
                  // #935
                  <View style={{ gap: space.sm }}>
                    {/* #935 */}
                    <SectionTitle trailing={<HelperPresence helper={helper} />}>
                      {t("helpSchedule")}
                    </SectionTitle>
                    {helper.scheduledNow ? (
                      <Text style={{ ...type.subhead, color: colors.label }}>
                        {t("helpScheduledNow")}
                      </Text>
                    ) : null}
                    {helper.challenges.length > 0 ? (
                      <View
                        accessible
                        accessibilityLabel={`${t("helpChallengeAlerts")}, ${helper.challenges
                          .map((challenge) => challenge.name)
                          .join(", ")}`}
                        style={{ alignItems: "center", flexDirection: "row", gap: space.sm }}
                      >
                        <SymbolView
                          accessible={false}
                          name="bell"
                          size={15}
                          tintColor={colors.washSecondaryLabel}
                        />
                        <Text
                          style={{ ...type.subhead, color: colors.washSecondaryLabel, flex: 1 }}
                        >
                          {helper.challenges.map((challenge) => challenge.name).join(", ")}
                        </Text>
                      </View>
                    ) : null}
                    {helper.availability.length > 0 ? (
                      <>
                        <View style={{ marginHorizontal: -16 }}>
                          <AvailabilityOverview
                            days={overviewDays(helper.availability, language)}
                            intervals={helper.availability}
                            language={language}
                          />
                        </View>
                        <Text style={{ ...type.footnote, color: colors.washSecondaryLabel }}>
                          {t("helpScheduleNote")}
                        </Text>
                      </>
                    ) : (
                      <Text style={{ ...type.subhead, color: colors.washSecondaryLabel }}>
                        {t("helpScheduleEmpty")}
                      </Text>
                    )}
                  </View>
                ) : null}
              </>
            }
          />

          {person ? (
            <RevealView>
              <View
                style={{
                  columnGap: space.xxl,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "center",
                }}
              >
                {entry ? (
                  <QuietAction
                    label={t("diaryRemoveFromDiary")}
                    busy={busy === "remove"}
                    disabled={busy !== null}
                    onPress={() => preview || confirmRemove()}
                  />
                ) : null}
                <QuietAction
                  label={t("reportContent")}
                  onPress={() => preview || reportContent({ userId: person.userId }, t)}
                />
              </View>
            </RevealView>
          ) : null}
        </>
      )}
    </View>
  );
  // Room within the band, which already stops at the side column. Beside a column the native
  // back item stands in it, so only a floating back takes the bar's leading corner (H55).
  const backInBar =
    floatingBack || preview !== undefined || process.env.EXPO_OS !== "ios" || !sideRegion.edge;
  const titleRoom = {
    left: backInBar ? Math.max(0, BACK_ROOM - side.left) : 0,
    right: 0,
  };

  return (
    <GlassBackdrop>
      <View style={{ flex: 1 }}>
        {floatingBack ? <FloatingBackButton onPress={goBack} /> : null}
        {preview ? null : <PhotoPullDismissal hasPhoto={Boolean(shown?.photoUrl)} />}
        {preview || !floatingBack ? null : <Stack.Screen options={{ headerShown: false }} />}
        {cv.viewer}
        <DiaryNoteEditor
          visible={!preview && editingNote && entry !== null}
          initialNote={entry?.note ?? null}
          photoUrl={shown?.photoUrl}
          onClose={() => setEditingNote(false)}
          onSave={(note) => patch({ note }, "note")}
        />
        <GlassBackdropContent>
          {shown ? (
            <SideBleed reach="window">
              <ImageBackdrop uri={shown.photoUrl} dark={dark} fallback={noPhotoTint} strong />
            </SideBleed>
          ) : null}
          {shown ? (
            <ProfilePage
              controller={page}
              testID="person-profile"
              image={shown.photoUrl}
              name={shown.displayName}
              status={shown.headline}
              userId={shown.userId}
              nameColor={nameColor}
              titleRoom={titleRoom}
              barBackdrop={
                <ImageBackdrop uri={shown.photoUrl} dark={dark} fallback={noPhotoTint} strong />
              }
              nativeBar={!floatingBack && !preview}
            >
              <View
                style={{
                  paddingBottom: Math.max(40, tabBarBottomInset + 24),
                  paddingLeft: side.left,
                  paddingRight: side.right,
                }}
              >
                <InkContext.Provider value={ink}>
                  <ProminentSectionsProvider>{content}</ProminentSectionsProvider>
                </InkContext.Provider>
              </View>
            </ProfilePage>
          ) : (
            <ScrollView
              testID="person-profile"
              contentInsetAdjustmentBehavior="never"
              contentContainerStyle={{
                paddingBottom: Math.max(40, tabBarBottomInset + 24),
                paddingLeft: side.left,
                paddingRight: side.right,
                paddingTop: insets.top + 64,
              }}
            >
              {content}
            </ScrollView>
          )}
        </GlassBackdropContent>
        {shown && roleName ? (
          <Animated.View
            testID="person-profile-role"
            pointerEvents="none"
            style={[
              {
                maxWidth: roleRoom,
                position: "absolute",
                right: side.right + ACCOUNT_WALLET_BUTTON_INSET,
                top: barTop,
                zIndex: zIndex.control,
              },
              roleMotion,
            ]}
          >
            <RolePill icon={iconForRole(roleName)} label={roleName} />
          </Animated.View>
        ) : null}
      </View>
    </GlassBackdrop>
  );
}
