import {
  Link,
  useLocalSearchParams,
  usePreventZoomTransitionDismissal,
  useRouter,
} from "expo-router";
import Stack from "expo-router/stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { runOnJS, useAnimatedReaction } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityLinkSection } from "@/components/activity-link-rows";
import { ImageBackdrop, ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { useCvViewer } from "@/components/cv-viewer";
import { DiaryNoteEditor } from "@/components/diary-note-editor";
import { FavouriteStar } from "@/components/favourite-star";
import { FloatingBackButton } from "@/components/floating-back-button";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { AvailabilityOverview } from "@/components/help-desk/availability-timeline";
import { HelperCompany, HelperPresence } from "@/components/help-desk/rows";
import { EmptyState, InfoRow, Section, Separator } from "@/components/native-ui";
import { SectionTitle } from "@/components/page-section";
import { PersonAvatar } from "@/components/person-avatar";
import {
  ProfileAvatarCollapse,
  ProfileAvatarCollapseAnchor,
  useProfileAvatarCollapse,
} from "@/components/profile-avatar-collapse";
import { ProfileCard } from "@/components/profile-card";
import { QuietAction } from "@/components/profile-facts";
import { NoteRow, QuickAction } from "@/components/profile-parts";
import {
  ProfilePhotoExpansion,
  ProfilePhotoPage,
  ProfilePhotoPull,
  profileRefreshControl,
} from "@/components/profile-photo-expansion";
import { ProfileRows } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RolePill } from "@/components/role-pill";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import {
  RevealView,
  SkeletonGroup,
  SkeletonProfileHeader,
  SkeletonSection,
} from "@/components/skeleton";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import type { DiaryEntry } from "@/lib/diary";
import type { DirectoryEntry } from "@/lib/directory";
import { haptic } from "@/lib/haptics";
import { type HelperDetail, overviewDays } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { mascotBackgroundRgb } from "@/lib/mascot-avatar";
import { safeBack } from "@/lib/navigation";
import { isTransientError } from "@/lib/offline-error";
import { PROFILE_PHOTO_REST } from "@/lib/profile-photo-expansion";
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
import { isPadIdiom } from "@/lib/tabs";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** Touches starting this close to the left edge still swipe the screen away. */
const EDGE_SWIPE_WIDTH = 32;

/**
 * The zoom transition from a list also closes the screen on a downward drag, the same drag that
 * opens the photo (H55). With a photo, only the edge swipe keeps closing it. The bounds wait for
 * the mount: expo-router drops bounds given before its transition registers, and never retries.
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
/** A list's seed as the header's data: identity only, every section still empty. */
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

type State =
  | { status: "loading" }
  | { status: "ready"; person: DirectoryEntry; helper: HelperDetail<DirectoryEntry> | null }
  | { status: "missing" }
  | { status: "error"; error: Error };

/**
 * A saved person's profile (#934, #935), opened from a diary row. People get
 * into the diary only by a badge scan, so there is no Save here. The API
 * answers 404 for a hidden profile and for a person the reader may not open,
 * so both show the same unavailable state. The diary entry carries the
 * reader's favorite and note.
 */
export function PersonProfileScreen({
  source = "diary",
  preview,
}: {
  source?: "diary" | "helpDesk" | "requester";
  /** The owner's look at their own card, exactly as a scan opens it: nothing here writes. */
  preview?: { person: DirectoryEntry; onClose: () => void };
} = {}) {
  const avatarSize = isPadIdiom() ? 144 : 112;
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = preview ? preview.person.userId : Number(id);
  const router = useRouter();
  const { t, language } = useLocale();
  const readable = useParticipantLayout("detail");
  const side = useSideInsets();
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const tabBarBottomInset = useRouterTabBarBottomInset();
  // iOS pads the content itself instead of an automatic inset under the
  // transparent header: a canceled swipe-to-dismiss changes that inset for a
  // moment and left the page shifted, half-collapsing the avatar.
  // The pull that opens the photo is also the page's refresh: there is no refresh control then.
  const avatarCollapse = useProfileAvatarCollapse(undefined, {
    insetAdjusted: false,
    onExpand: () => void onRefresh(),
  });
  // The bar's blur and title appear only once the large name has scrolled under it.
  const {
    progress: titleProgress,
    ref: nameRef,
    update: revealTitle,
  } = useNameReveal(useBarCentreY());
  const nameFade = useLargeTitleFade(titleProgress);
  const { expansion, scrollOffset } = avatarCollapse;
  const [scrolled, setScrolled] = useState(false);
  useAnimatedReaction(
    () => scrollOffset.value > 8,
    (next, previous) => {
      if (next !== previous) runOnJS(setScrolled)(next);
    },
  );
  // A closing photo holds the page back, so the name is where the scroll says only once it rests.
  useAnimatedReaction(
    () => (expansion.value <= PROFILE_PHOTO_REST ? scrollOffset.value : null),
    (offset) => {
      if (offset !== null) runOnJS(revealTitle)();
    },
  );
  const [state, setState] = useState<State>({ status: "loading" });
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [refreshing, setRefreshing] = useState(false);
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
  const nativeEdge = !floatingBack && hasNativeScrollEdge();

  // What the list that opened this page already knew (memory only, #935): the
  // header draws from it on the first frame while the rest loads.
  const seed = useMemo(
    () => (source === "requester" ? requesterSeed(userId) : personSeed(userId)),
    [source, userId],
  );

  const load = useCallback(async () => {
    const request = ++requestId.current;
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      setState({ status: "missing" });
      return;
    }
    const diary = apiFetch<{ items: DiaryEntry[] }>("/api/me/diary").catch(() => null);
    let personId = userId;
    setLoadError(null);
    // H63: the same person reads the same from a contact, an activity or a request, so where the
    // help desk would show this reader their helper profile, it joins in. A refusal means this
    // reader has no helper view of them.
    // Its failure is reported beside the profile, which does not wait on it to be shown.
    const readHelper = (id: number) =>
      apiFetch<HelperDetail<DirectoryEntry>>(`/api/helpdesk/helpers/${id}`).catch((cause) => {
        if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404))
          return null;
        if (request === requestId.current) {
          setLoadError(cause instanceof Error ? cause : new Error(String(cause)));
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
        setState({ status: "ready", person: value.profile, helper: value });
      } else {
        const helper =
          source === "requester" ? await readHelper(personId) : ((await alongside) ?? null);
        if (request !== requestId.current) return;
        setState({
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
        setState(
          helper?.profile
            ? { status: "ready", person: helper.profile, helper }
            : { status: "missing" },
        );
      } else {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        setLoadError(error);
        setState((current) => (current.status === "ready" ? current : { status: "error", error }));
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

  const previewed = preview?.person;
  useEffect(() => {
    if (previewed) {
      setState({ status: "ready", person: previewed, helper: null });
      // A scan adds the person to the reader's contacts, with its star and note.
      setEntry({ starred: false, note: null } as DiaryEntry);
      return;
    }
    setState({ status: "loading" });
    setEntry(null);
    setLoadError(null);
    void load();
  }, [load, previewed]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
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
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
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
  // The header: the loaded profile, else the list's seed while it loads or failed.
  const shown =
    person ??
    (seed && (state.status === "loading" || state.status === "error") ? seedEntry(seed) : null);
  // The loaded profile carries the role; the seed stands in for it until the helper loads (H61).
  const roleName =
    helper?.visibleRoleName ??
    person?.roleName ??
    (person || source !== "helpDesk" ? null : seed?.roleName);
  // H44/H48: the photo's colors, or the same color as the assigned mascot.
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

  return (
    <View ref={avatarCollapse.hostRef} onLayout={avatarCollapse.onHostLayout} style={{ flex: 1 }}>
      {floatingBack ? <FloatingBackButton onPress={goBack} /> : null}
      {preview ? null : <PhotoPullDismissal hasPhoto={Boolean(shown?.photoUrl)} />}
      {preview || !floatingBack ? null : <Stack.Screen options={{ headerShown: false }} />}
      {cv.viewer}
      <DiaryNoteEditor
        visible={!preview && editingNote && entry !== null}
        initialNote={entry?.note ?? null}
        onClose={() => setEditingNote(false)}
        onSave={(note) => {
          setEditingNote(false);
          patch({ note }, "note");
        }}
      />
      {shown ? (
        <SideBleed reach="window">
          <ImageBackdrop uri={shown.photoUrl} dark={dark} fallback={noPhotoTint} />
        </SideBleed>
      ) : null}
      <ProfilePhotoPull controller={avatarCollapse}>
        <ScrollEdge enabled={nativeEdge} active={scrolled}>
          <Animated.ScrollView
            ref={avatarCollapse.scrollRef}
            testID="person-profile"
            onScroll={avatarCollapse.onScroll}
            onTouchStart={avatarCollapse.onScrollBeginDrag}
            onContentSizeChange={avatarCollapse.onContentSizeChange}
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="never"
            style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1,
              gap: 24,
              // A short profile still scrolls to the collapsed avatar (#935).
              minHeight: shown ? avatarCollapse.contentMinHeight : undefined,
              // On the content, not the scroll view: the hero is absolute and so spans the full width,
              // under the side column, while the rows stay clear of it.
              paddingBottom: Math.max(40, tabBarBottomInset + 24),
              paddingLeft: side.left,
              paddingRight: side.right,
              paddingTop: insets.top + (usesCustomAndroidHeader ? 64 : 52),
            }}
            refreshControl={profileRefreshControl(avatarCollapse, {
              refreshing,
              onRefresh: () => void onRefresh(),
            })}
          >
            {shown ? (
              <ImageHero
                uri={shown.photoUrl}
                dark={dark}
                fallback={noPhotoTint}
                overscroll={avatarCollapse.overscroll}
                testID="person-hero"
              />
            ) : null}
            <ProfilePhotoPage controller={avatarCollapse} style={{ gap: 24, ...readable.content }}>
              {loadError && state.status === "ready" ? (
                <RequestFeedback
                  error={loadError}
                  onRetry={isTransientError(loadError) ? () => load() : undefined}
                />
              ) : null}
              {state.status === "missing" ? (
                <EmptyState icon="person.crop.circle" title={t("directoryPersonNotFound")} />
              ) : !shown ? (
                state.status === "error" ? (
                  <RequestFeedback
                    error={state.error}
                    onRetry={isTransientError(state.error) ? () => load() : undefined}
                  />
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
                          onRetry={isTransientError(state.error) ? () => load() : undefined}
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
                      !(person.enterprises ?? []).some(
                        (company) => company.name === helper.affiliation,
                      ) ? (
                        <HelperCompany helper={helper} />
                      ) : undefined
                    }
                    afterName={helper ? <HelperPresence helper={helper} /> : undefined}
                    data={shown}
                    nameColor={nameColor}
                    onImageHero={Boolean(shown?.photoUrl)}
                    onNameLayout={avatarCollapse.onNameLayout}
                    nameRowRef={nameRef}
                    nameRowStyle={nameFade}
                    avatar={
                      <ProfileAvatarCollapseAnchor controller={avatarCollapse} size={avatarSize}>
                        <Pressable
                          accessible={avatarCollapse.expandable}
                          accessibilityLabel={t("profilePhotoEnlarge")}
                          accessibilityRole="imagebutton"
                          disabled={!avatarCollapse.expandable}
                          onPress={() => avatarCollapse.setPhotoExpanded(true)}
                        >
                          <Link.AppleZoomTarget>
                            <PersonAvatar
                              userId={shown.userId}
                              size={avatarSize}
                              name={shown.displayName}
                              uri={shown.photoUrl}
                            />
                          </Link.AppleZoomTarget>
                        </Pressable>
                      </ProfileAvatarCollapseAnchor>
                    }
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
                    actions={
                      entry ? (
                        <View style={{ flexDirection: "row", gap: 10 }}>
                          <QuickAction
                            icon={entry.starred ? "star.fill" : "star"}
                            iconTint={entry.starred ? colors.warning : colors.accent}
                            label={t(entry.starred ? "diaryUnfavourite" : "diaryFavourite")}
                            title={t("diaryFavourite")}
                            selected={entry.starred}
                            iconNode={<FavouriteStar on={entry.starred} size={22} />}
                            busy={busy === "star"}
                            onPress={() => preview || patch({ starred: !entry.starred }, "star")}
                          />
                          {/* With a note, its section below shows it; the tile edits it. */}
                          <QuickAction
                            icon="note.text"
                            label={t(entry.note ? "diaryEditNote" : "diaryNote")}
                            title={t(entry.note ? "diaryEditNote" : "diaryNote")}
                            busy={busy === "note"}
                            onPress={() => preview || setEditingNote(true)}
                          />
                        </View>
                      ) : undefined
                    }
                    afterBio={
                      <>
                        {entry?.note ? (
                          <Section title={t("diaryNote")}>
                            <NoteRow
                              note={entry.note}
                              hint={t("diaryEditNote")}
                              onPress={() => setEditingNote(true)}
                            />
                          </Section>
                        ) : null}
                        {(person?.enterprises ?? []).length > 0 ? (
                          <ProfileRows
                            kind="sponsor"
                            items={(person?.enterprises ?? []).map((company) => ({
                              key: String(company.id),
                              name: company.name,
                              uri: company.logoUrl,
                              href: `/companies/${company.id}`,
                            }))}
                          />
                        ) : null}

                        <ActivityLinkSection
                          title={t(
                            (person?.activities?.length ?? 0) === 1 ? "personTalk" : "personTalks",
                          )}
                          items={person?.activities ?? []}
                        />

                        {/* A helper's hours are why you opened them: above projects and talks. */}
                        {helper ? (
                          <View style={{ gap: space.xs }}>
                            <SectionTitle>{t("helpSchedule")}</SectionTitle>
                            <Section
                              footer={
                                helper.availability.length > 0 ? t("helpScheduleNote") : undefined
                              }
                            >
                              {helper.challenges.length > 0 ? (
                                <InfoRow
                                  label={t("helpChallengeAlerts")}
                                  value={helper.challenges
                                    .map((challenge) => challenge.name)
                                    .join(", ")}
                                />
                              ) : null}
                              {helper.scheduledNow ? (
                                <>
                                  {helper.challenges.length > 0 ? <Separator inset={16} /> : null}
                                  <Text
                                    style={{ ...type.subhead, color: colors.label, padding: 16 }}
                                  >
                                    {t("helpScheduledNow")}
                                  </Text>
                                </>
                              ) : null}
                              {helper.challenges.length > 0 || helper.scheduledNow ? (
                                <Separator inset={16} />
                              ) : null}
                              {helper.availability.length > 0 ? (
                                <AvailabilityOverview
                                  days={overviewDays(helper.availability, language)}
                                  intervals={helper.availability}
                                  language={language}
                                />
                              ) : (
                                <Text
                                  style={{
                                    ...type.subhead,
                                    color: colors.secondaryLabel,
                                    padding: 16,
                                  }}
                                >
                                  {t("helpScheduleEmpty")}
                                </Text>
                              )}
                            </Section>
                          </View>
                        ) : null}
                      </>
                    }
                  />

                  {person ? (
                    <RevealView>
                      <View>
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
            </ProfilePhotoPage>
            {shown ? (
              <ProfilePhotoExpansion controller={avatarCollapse} image={shown.photoUrl} />
            ) : null}
          </Animated.ScrollView>
        </ScrollEdge>
      </ProfilePhotoPull>
      {shown ? (
        <ProfileAvatarCollapse
          userId={shown.userId}
          controller={avatarCollapse}
          image={shown.photoUrl}
          name={shown.displayName}
          size={avatarSize}
        />
      ) : null}
      {scrolled && shown ? (
        <ScrollBarTitle
          nativeEdge={nativeEdge}
          progress={titleProgress}
          title={shown.displayName}
          end={roleName ? 160 : 16}
          backdrop={<ImageBackdrop uri={shown.photoUrl} dark={dark} fallback={noPhotoTint} />}
        />
      ) : null}
      {roleName ? (
        // H61: drawn over the screen on iOS too: an item in the native bar makes the whole bar
        // take touches, so the floating back circle under it stopped responding.
        <View
          pointerEvents="none"
          style={{
            alignItems: "center",
            height: 44,
            justifyContent: "center",
            position: "absolute",
            right: 16 + side.right,
            top: insets.top,
            zIndex: 6,
          }}
        >
          <RolePill icon={iconForRole(roleName)} label={roleName} />
        </View>
      ) : null}
    </View>
  );
}
