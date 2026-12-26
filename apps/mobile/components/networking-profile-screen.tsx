import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Modal, StyleSheet, Text, View } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { ActionTile, ActionTiles } from "@/components/action-tile";
import { ActivityBackdrop } from "@/components/activity-hero";
import { useCvViewer } from "@/components/cv-viewer";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { FormCard, RisingFormCard } from "@/components/form-card";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { GlassView } from "@/components/glass-view";
import { HelperProfileSection } from "@/components/help-desk/helper-profile-section";
import { ActionButton, AppSwitch, Section, Separator } from "@/components/native-ui";
import { PersonProfileScreen } from "@/components/person-profile-screen";
import { PressableFeedback, TapSurface } from "@/components/pressable-feedback";
import { ProfileCard, type ProfileCardData } from "@/components/profile-card";
import { VisibilityToggle } from "@/components/profile-parts";
import { ProfilePhotoMenu } from "@/components/profile-photo-menu";
import { ProfileVisibilityTutorial } from "@/components/profile-visibility-tutorial";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialLinksEditor } from "@/components/social-links-editor";
import { SymbolView } from "@/components/symbol";
import { FILL } from "@/components/title-line";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { alert } from "@/lib/alert";
import { apiErrorText } from "@/lib/api-error-reason";
import type { DirectoryEntry } from "@/lib/directory";
import { fetchGithubAccount, type GithubAccount, linkGithubAccount } from "@/lib/github";
import { haptic } from "@/lib/haptics";
import type { MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { useMeContext } from "@/lib/me-context";
import {
  BIO_MAX,
  draftFromProfile,
  fetchNetworkingProfile,
  HEADLINE_MAX,
  invalidSocialIds,
  LOCATION_MAX,
  type NetworkingDraft,
  type NetworkingProfile,
  OWN_CV_PATH,
  saveNetworkingProfile,
} from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { cvErrorKey, deleteCv, pickCv, uploadCv } from "@/lib/profile-cv";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useFirstVisitTutorial } from "@/lib/use-first-visit-tutorial";
import { useHelpDraftGuard } from "@/lib/use-help-draft-guard";
import { useRead } from "@/lib/use-read";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, pressed, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { useParticipantLayout } from "@/theme/layout-participant";
import { rowShare } from "@/theme/row-share";
import { zIndex } from "@/theme/tokens";

const AVATAR_SIZE = 112;
const SHARE_PANEL_ROOM = 116;
/** How long after the last change the profile saves itself. */
const AUTOSAVE_AFTER_MS = 800;

const NOTICE = [
  {
    icon: "wave.3.right",
    title: "networkingNoticeScanTitle",
    body: "networkingNoticeScanBody",
  },
  { icon: "tv", title: "networkingNoticeScreensTitle", body: "networkingNoticeScreensBody" },
  { icon: "eye", title: "networkingTourEyeTitle", body: "networkingTourEyeBody" },
  { icon: "eye.slash", title: "networkingNoticeOffTitle", body: "networkingNoticeOffBody" },
] as const;

/** #934, #935. Edits save themselves; the only decision is the switch that shares the profile. */
export default function NetworkingProfileScreen() {
  // The preview is read in the reader's own appearance.
  const [previewing, setPreviewing] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // The profile page hides Android's status bar, and a modal's top inset then drops to 0.
  const previewInsets =
    process.env.EXPO_OS === "android"
      ? { ...insets, top: Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0) }
      : insets;
  const side = useSideInsets();
  const chromeTop = useCardChromeTop();
  const { t } = useLocale();
  const readable = useParticipantLayout("detail", true);
  const { me } = useMeContext();
  const [helperProfile, setHelperProfile] = useState<MyHelperProfile<DirectoryEntry> | null>(null);
  const [profile, setProfile] = useState<NetworkingProfile | null>(null);
  const [draft, setDraft] = useState<NetworkingDraft | null>(null);
  // What the next save sends: it can run after the screen has closed.
  const latest = useRef<NetworkingDraft | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const unsavedRef = useRef(false);
  const autosave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [invalidLinks, setInvalidLinks] = useState<string[]>([]);
  const sharing = useRef(false);
  const sharingTask = useRef<Promise<void>>(Promise.resolve());
  const [explaining, setExplaining] = useState(false);
  const [cvBusy, setCvBusy] = useState<"upload" | "remove" | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const cv = useCvViewer();
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [githubAccount, setGithubAccount] = useState<GithubAccount | null>(null);
  const [linkingGithub, setLinkingGithub] = useState(false);
  const focused = useIsFocused();
  const tutorial = useFirstVisitTutorial({
    name: "profile-visibility",
    userId: me?.id,
    ready: draft !== null,
    interrupted: !focused || explaining || previewing || cvBusy !== null || linkingGithub,
  });
  const profileRef = useRef<NetworkingProfile | null>(null);
  // One key per pending change set, so a retried save replays instead of re-applying.
  const idempotencyKey = useRef<string | null>(null);
  // The card omits projects while they are hidden; keep the last ones seen so
  // the editor can show what hiding withholds.
  const knownProjects = useRef<Pick<ProfileCardData, "projects" | "challenges">>({
    projects: [],
    challenges: [],
  });

  const patchDraft = useCallback((patch: Partial<NetworkingDraft>) => {
    if (!latest.current) return;
    idempotencyKey.current = null;
    latest.current = { ...latest.current, ...patch };
    setDraft(latest.current);
  }, []);

  const markUnsaved = useCallback((value: boolean) => {
    unsavedRef.current = value;
    setUnsaved(value);
  }, []);

  /** The card as the server has it now. The draft stays: more may have been typed meanwhile. */
  const showStored = useCallback((next: NetworkingProfile) => {
    if (next.preview.projects.length > 0) {
      knownProjects.current = {
        projects: next.preview.projects,
        challenges: next.preview.challenges,
      };
    } else if (next.showProject) {
      knownProjects.current = { projects: [], challenges: [] };
    }
    profileRef.current = next;
    setProfile(next);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await fetchNetworkingProfile();
      showStored(next);
      // Typed while the read was on its way.
      if (unsavedRef.current) return;
      latest.current = draftFromProfile(next);
      setDraft(latest.current);
    } catch (cause) {
      setLoadError(toError(cause));
    }
  }, [showStored]);

  useEffect(() => {
    void load();
  }, [load]);

  // The linked account is read on its own: the card omits it while hidden (#934).
  const github = useRead(fetchGithubAccount, setGithubAccount);
  async function linkGithub(selectAccount: boolean) {
    setLinkingGithub(true);
    try {
      if (await linkGithubAccount(selectAccount)) await github.retry();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("networkingGithubLinkError")), () => {
        void linkGithub(selectAccount);
      });
    } finally {
      setLinkingGithub(false);
    }
  }

  // Publishing the help desk profile (its own page) also shares this one: re-read on return.
  const settled = useRef(false);
  const reload = useCallback(() => {
    if (!settled.current) {
      settled.current = true;
      return;
    }
    // Coming back must not overwrite what is still unsaved, a half-typed link included.
    if (unsavedRef.current || invalidSocialIds(latest.current?.socials ?? []).length > 0) return;
    void load();
  }, [load]);
  useFocusEffect(reload);

  /** Publishing as a mentor shares this profile too (H61), and the next save must not undo that. */
  const helperChanged = useCallback(
    (next: MyHelperProfile<DirectoryEntry>) => {
      setHelperProfile(next);
      if (!next.published || !profileRef.current || profileRef.current.directoryVisible) return;
      fetchNetworkingProfile().then(
        (current) => {
          showStored(current);
          patchDraft({ directoryVisible: current.directoryVisible });
        },
        () => undefined,
      );
    },
    [patchDraft, showStored],
  );

  // A save sends the photo's and the CV's switches, which an upload in progress is about to change.
  const uploading = cvBusy !== null || photoBusy;

  function saveSoon() {
    if (autosave.current) clearTimeout(autosave.current);
    autosave.current = setTimeout(() => void saveNow.current(), AUTOSAVE_AFTER_MS);
  }

  function update(patch: Partial<NetworkingDraft>) {
    patchDraft(patch);
    markUnsaved(true);
    if (patch.socials) setInvalidLinks([]);
    saveSoon();
  }

  async function save() {
    if (autosave.current) clearTimeout(autosave.current);
    autosave.current = null;
    if (!unsavedRef.current || uploading) return;
    await sharingTask.current;
    const change = latest.current;
    if (!change || !unsavedRef.current) return;
    markUnsaved(false);
    setInvalidLinks(invalidSocialIds(change.socials));
    idempotencyKey.current ??= createIdempotencyKey();
    const key = idempotencyKey.current;
    try {
      showStored(await saveNetworkingProfile(change, key));
    } catch (cause) {
      markUnsaved(true);
      showFailure(cause, apiErrorText(cause, t, t("networkingSaveError")), () => {
        void saveNow.current();
      });
    }
  }
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void saveNow.current();
    });
    return () => {
      subscription.remove();
      void saveNow.current();
    };
  }, []);
  useEffect(() => {
    if (!uploading) void saveNow.current();
  }, [uploading]);

  /** The switch shows what the server holds: a failed change goes back to where it was. */
  async function applySharing(directoryVisible: boolean) {
    sharing.current = true;
    patchDraft({ directoryVisible });
    try {
      if (!latest.current) return;
      showStored(await saveNetworkingProfile(latest.current));
      void haptic("success");
    } catch (cause) {
      patchDraft({ directoryVisible: !directoryVisible });
      showFailure(cause, apiErrorText(cause, t, t("networkingSaveError")), () => {
        share(directoryVisible);
      });
    } finally {
      sharing.current = false;
    }
  }

  function share(directoryVisible: boolean) {
    sharingTask.current = applySharing(directoryVisible);
  }

  /** Starting to share is consent, so it first says what it publishes. Stopping never asks. */
  function changeSharing(directoryVisible: boolean) {
    // Not disabled while one is on its way: dimming and back reads as a flicker.
    if (sharing.current) return;
    if (!directoryVisible) return share(false);
    alert(t("publicProfileVisible"), t("networkingAudience"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("networkingShareAction"), onPress: () => share(true) },
    ]);
  }

  // Stable: the card restarts its slide when this changes, and the save renders the screen again.
  const leave = useCallback(() => {
    void saveNow.current();
    router.back();
  }, [router]);

  /** The CV file saves on its own; only its sharing goes with the profile. */
  async function changeCv(action: "upload" | "remove") {
    if (cvBusy) return;
    setCvBusy(action);
    try {
      let next: NetworkingProfile;
      if (action === "upload") {
        const picked = await pickCv();
        if (!picked) return;
        next = await uploadCv(picked);
      } else {
        next = await deleteCv();
      }
      showStored(next);
      patchDraft({ shareCv: next.cv ? next.shareCv : null });
      void haptic("success");
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t(cvErrorKey(cause, action))));
    } finally {
      setCvBusy(null);
    }
  }

  /** The upload already stored the switch; pending text edits stay. */
  function photoShown() {
    patchDraft({ showPhoto: true });
  }

  function confirmRemoveCv() {
    alert(t("networkingCvRemove"), undefined, [
      { text: t("cancel"), style: "cancel" },
      { text: t("remove"), style: "destructive", onPress: () => void changeCv("remove") },
    ]);
  }

  const held = uploading && unsaved;
  useHelpDraftGuard(false, held);
  const fullName = me ? [me.name, me.surname].filter(Boolean).join(" ") || me.email : "";

  function openCv() {
    if (!profile?.cv) return;
    cv.open(fullName, OWN_CV_PATH);
  }

  function shownName(form: NetworkingDraft) {
    const surname = me?.surname ?? "";
    return form.showSurname || !surname
      ? fullName
      : `${me?.name ?? ""} ${Array.from(surname)[0]}.`.trim();
  }

  function scannedEntry(current: NetworkingProfile, form: NetworkingDraft): DirectoryEntry {
    return {
      ...current.preview,
      displayName: shownName(form),
      photoUrl: form.showPhoto ? (me?.image ?? null) : null,
      headline: form.headline.trim() || null,
      bio: form.bio.trim() || null,
      locationNote: form.locationNote.trim() || null,
      ...(helperProfile ? { helpTopics: helperProfile.topics } : {}),
      socials: [
        ...(form.showGithub
          ? current.preview.socials.filter((link) => link.kind === "github")
          : []),
        ...form.socials.filter((link) => link.kind !== "github" && link.url.trim()),
      ],
      ...(form.showProject ? knownProjects.current : { projects: [], challenges: [] }),
      cvUrl: form.shareCv ? OWN_CV_PATH : null,
    };
  }

  function renderCard(current: NetworkingProfile, form: NetworkingDraft): ReactNode {
    const hasCv = current.cv !== null;
    const cvTile = hasCv ? (
      <ActionTile
        icon="doc.text"
        label={t("directoryCv")}
        busy={cvBusy !== null || cv.opening}
        dimmed={form.shareCv === false}
        onPress={openCv}
        accessory={
          <VisibilityToggle
            visible={form.shareCv === true}
            label={t("directoryCv")}
            onChange={(shareCv) => update({ shareCv })}
          />
        }
      />
    ) : (
      <ActionTile
        icon="plus"
        label={t("networkingCvUpload")}
        busy={cvBusy === "upload"}
        onPress={() => void changeCv("upload")}
      />
    );
    // An application CV is read-only here; only an upload can be replaced or removed.
    const manageCv = current.cv?.source === "upload";
    const actions = (
      <View style={{ gap: 14 }}>
        {/* #934: favorite and note belong to whoever scans you, so they are inert here. */}
        <ActionTiles>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={{ ...rowShare(!readable.stacked, 2), opacity: pressed.disabledOpacity }}
          >
            <ActionTiles>
              <ActionTile icon="star" label={t("diaryFavourite")} onPress={() => {}} />
              <ActionTile icon="note.text" label={t("diaryNote")} onPress={() => {}} />
            </ActionTiles>
          </View>
          {cvTile}
        </ActionTiles>
        {manageCv ? (
          <Section>
            <CvRow
              label={t("networkingCvReplace")}
              disabled={cvBusy !== null}
              onPress={() => void changeCv("upload")}
            />
            <Separator />
            <CvRow
              label={t("networkingCvRemove")}
              destructive
              disabled={cvBusy !== null}
              onPress={confirmRemoveCv}
            />
          </Section>
        ) : null}
      </View>
    );

    const displayName = shownName(form);
    return (
      <ProfileCard
        data={{
          displayName,
          headline: form.headline,
          bio: form.bio,
          locationNote: form.locationNote,
          socials: current.preview.socials,
          ...knownProjects.current,
        }}
        actions={actions}
        avatar={
          <View style={{ height: AVATAR_SIZE, width: AVATAR_SIZE }}>
            <View style={{ opacity: form.showPhoto ? 1 : 0.4 }}>
              <ProfilePhotoMenu
                userId={me?.id}
                name={fullName}
                image={me?.image}
                size={AVATAR_SIZE}
                publicProfile={{ onShown: photoShown, onBusyChange: setPhotoBusy }}
              />
            </View>
            <View style={{ position: "absolute", right: -6, top: -6 }}>
              <VisibilityToggle
                visible={form.showPhoto}
                label={t("networkingShowPhoto")}
                onChange={(showPhoto) => update({ showPhoto })}
              />
            </View>
          </View>
        }
        edit={{
          linksEditor: (
            <View style={{ gap: 12 }}>
              {github.error ? (
                <RequestFeedback error={github.error} onRetry={github.retry} />
              ) : null}
              <SocialLinksEditor
                links={form.socials}
                github={
                  githubAccount
                    ? {
                        ...githubAccount,
                        shown: form.showGithub,
                        onShown: (showGithub) => update({ showGithub }),
                        onLink: (selectAccount) => void linkGithub(selectAccount),
                        linking: linkingGithub,
                      }
                    : undefined
                }
                invalid={invalidLinks}
                onChange={(socials) => update({ socials })}
              />
            </View>
          ),
          headline: form.headline,
          bio: form.bio,
          locationNote: form.locationNote,
          onHeadline: (headline) => update({ headline }),
          onBio: (bio) => update({ bio }),
          onLocationNote: (locationNote) => update({ locationNote }),
          headlineMax: HEADLINE_MAX,
          bioMax: BIO_MAX,
          locationMax: LOCATION_MAX,
          surnameShared: form.showSurname,
          onSurnameShared: (showSurname) => update({ showSurname }),
          projectsShared: form.showProject,
          onProjectsShared: (showProject) => update({ showProject }),
          projectsPlaceholder: t("publicProfileShowProject"),
          participant: attendsAsParticipant(me),
        }}
      />
    );
  }

  const sharingState = t(profile?.directoryVisible ? "networkingShared" : "networkingNotShared");
  const shareBand = Math.max(space.lg, insets.bottom) + SHARE_PANEL_ROOM;
  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <RisingFormCard dirty={held} onClosed={leave}>
        <FormCard
          action={
            profile && draft
              ? {
                  label: t("networkingPreview"),
                  onPress: () => setPreviewing(true),
                }
              : undefined
          }
          ambient={
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <ActivityBackdrop dark type="workshop" vivid />
            </View>
          }
          headerBackdrop={<ActivityBackdrop dark type="workshop" vivid />}
          closeDisabled={held}
          contentKind="detail"
          contentRoom={SHARE_PANEL_ROOM}
          onClose={leave}
          overlay={
            <>
              {profile && draft && process.env.EXPO_OS !== "android" ? (
                <TopEdgeBlur dark edge="bottom" height={shareBand} />
              ) : null}
              {profile && draft ? (
                <View
                  pointerEvents="box-none"
                  style={{
                    ...readable.content,
                    bottom: Math.max(space.lg, insets.bottom),
                    // H55: the rows' own column, clear of the Duo's side column the wash runs under.
                    left: 0,
                    paddingLeft: 16 + side.left,
                    paddingRight: 16 + side.right,
                    position: "absolute",
                    right: 0,
                    zIndex: zIndex.bandControl,
                  }}
                >
                  <GlassView
                    colorScheme="dark"
                    glassEffectStyle="regular"
                    style={{
                      alignItems: "center",
                      borderRadius: radius.pass,
                      flexDirection: "row",
                      gap: space.sm,
                      paddingHorizontal: space.lg,
                      paddingVertical: space.sm,
                    }}
                  >
                    <View style={FILL}>
                      <Text
                        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                        style={{ ...type.body, color: colors.onBackdrop }}
                      >
                        {t("publicProfileVisible")}
                      </Text>
                      <PressableFeedback
                        accessibilityRole="button"
                        feedback="opacity"
                        hitSlop={8}
                        onPress={() => setExplaining(true)}
                        style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
                      >
                        <Text
                          maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                          style={{
                            ...type.footnote,
                            color: colors.onBackdrop,
                            flexShrink: 1,
                            fontWeight: "600",
                          }}
                        >
                          {t("networkingShareMore")}
                        </Text>
                        <SymbolView
                          accessible={false}
                          name="chevron.right"
                          size={11}
                          tintColor={colors.onBackdrop}
                        />
                      </PressableFeedback>
                    </View>
                    {/* The switch says the same in its name. */}
                    <Text
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                      maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                      style={{ ...type.footnote, color: colors.onBackdropSecondary }}
                    >
                      {sharingState}
                    </Text>
                    <AppSwitch
                      accessibilityLabel={`${t("publicProfileVisible")}, ${sharingState}`}
                      value={Boolean(draft.directoryVisible)}
                      disabled={uploading}
                      onValueChange={changeSharing}
                    />
                  </GlassView>
                </View>
              ) : null}
              <Modal
                animationType="slide"
                onRequestClose={() => setExplaining(false)}
                transparent
                visible={explaining}
              >
                <TapSurface
                  accessibilityLabel={t("close")}
                  accessibilityRole="button"
                  onPress={() => setExplaining(false)}
                  style={{ flex: 1 }}
                />
                <GlassView
                  colorScheme="dark"
                  glassEffectStyle="regular"
                  style={{
                    borderCurve: "continuous",
                    borderRadius: radius.pass,
                    gap: space.lg,
                    marginBottom: Math.max(space.lg, insets.bottom),
                    marginHorizontal: space.sm,
                    padding: space.xl,
                  }}
                >
                  <Text style={{ ...type.headline, color: colors.onBackdrop }}>
                    {t("publicProfileVisible")}
                  </Text>
                  {NOTICE.map((point) => (
                    <View key={point.title} style={{ flexDirection: "row", gap: space.md }}>
                      <View style={{ alignItems: "center", paddingTop: 1, width: 28 }}>
                        <SymbolView
                          accessible={false}
                          name={point.icon}
                          size={21}
                          tintColor={colors.onBackdrop}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          selectable
                          style={{ ...type.callout, color: colors.onBackdrop, fontWeight: "700" }}
                        >
                          {t(point.title)}
                        </Text>
                        <Text
                          selectable
                          style={{ ...type.subhead, color: colors.onBackdropSecondary }}
                        >
                          {t(point.body)}
                        </Text>
                      </View>
                    </View>
                  ))}
                  <ActionButton
                    variant="quiet"
                    label={t("close")}
                    onPress={() => setExplaining(false)}
                    style={{ marginTop: space.sm }}
                  />
                </GlassView>
              </Modal>
              <Modal
                animationType="slide"
                onRequestClose={() => setPreviewing(false)}
                visible={previewing}
              >
                {/* The scanner's screen is an ordinary page, not this wash. */}
                <InkContext.Provider value={PAGE_INK}>
                  {previewing && profile && draft ? (
                    <View style={{ backgroundColor: colors.background, flex: 1 }}>
                      <SafeAreaInsetsContext.Provider value={previewInsets}>
                        <PersonProfileScreen
                          preview={{
                            person: scannedEntry(profile, draft),
                            onClose: () => setPreviewing(false),
                          }}
                        />
                      </SafeAreaInsetsContext.Provider>
                      <View
                        pointerEvents="box-none"
                        style={{
                          alignItems: "center",
                          bottom: Math.max(space.lg, insets.bottom),
                          left: 0,
                          position: "absolute",
                          right: 0,
                        }}
                      >
                        <ActionButton
                          glass
                          variant="quiet"
                          label={t("networkingPreviewExit")}
                          onPress={() => setPreviewing(false)}
                        />
                      </View>
                    </View>
                  ) : null}
                </InkContext.Provider>
              </Modal>
              {cv.viewer}
              <ProfileVisibilityTutorial visible={tutorial.visible} onDismiss={tutorial.dismiss} />
            </>
          }
          scrollTestID="networking-profile-scroll"
          title={t("networkingTitle")}
        >
          <DriftingSymbol name="person.2" top={chromeTop} />
          {profile && draft ? (
            <>
              <View style={{ gap: 24 }}>{renderCard(profile, draft)}</View>
              {/* H61 */}
              <HelperProfileSection onProfileChange={helperChanged} />
            </>
          ) : loadError ? null : (
            <RequestFeedback loading />
          )}

          {loadError ? (
            <RequestFeedback
              error={loadError}
              message={t("networkingLoadError")}
              onRetry={() => void load()}
            />
          ) : null}
        </FormCard>
      </RisingFormCard>
    </InkContext.Provider>
  );
}

function CvRow({
  label,
  destructive = false,
  disabled,
  onPress,
}: {
  label: string;
  destructive?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="row"
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        justifyContent: "center",
        minHeight: 50,
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: 16,
      }}
    >
      <Text
        style={{
          color: destructive ? colors.onBackdropDestructive : colors.onBackdrop,
          fontSize: type.callout.fontSize,
        }}
      >
        {label}
      </Text>
    </PressableFeedback>
  );
}
