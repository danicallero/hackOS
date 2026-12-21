import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { useCvViewer } from "@/components/cv-viewer";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { FormCard, RisingFormCard } from "@/components/form-card";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { GlassView } from "@/components/glass-view";
import { HelperProfileSection } from "@/components/help-desk/helper-profile-section";
import { AppSwitch, Section, Separator, SWITCH_IN_ROW_STYLE } from "@/components/native-ui";
import { PersonProfileScreen } from "@/components/person-profile-screen";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProfileCard, type ProfileCardData } from "@/components/profile-card";
import { QuickAction, VisibilityToggle } from "@/components/profile-parts";
import { ProfilePhotoMenu } from "@/components/profile-photo-menu";
import { ProfileVisibilityTutorial } from "@/components/profile-visibility-tutorial";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialLinksEditor } from "@/components/social-links-editor";
import { SymbolView } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { alert } from "@/lib/alert";
import type { DirectoryEntry } from "@/lib/directory";
import { fetchGithubAccount, type GithubAccount, linkGithubAccount } from "@/lib/github";
import { haptic } from "@/lib/haptics";
import type { MyHelperProfile } from "@/lib/help-desk";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { useMeContext } from "@/lib/me-context";
import {
  BIO_MAX,
  draftFromProfile,
  fetchNetworkingProfile,
  HEADLINE_MAX,
  LOCATION_MAX,
  type NetworkingDraft,
  type NetworkingProfile,
  OWN_CV_PATH,
  sameDraft,
  saveNetworkingProfile,
} from "@/lib/networking-profile";
import { attendsAsParticipant } from "@/lib/onboarding-journey";
import { cvErrorKey, deleteCv, pickCv, uploadCv } from "@/lib/profile-cv";
import { useFirstVisitTutorial } from "@/lib/use-first-visit-tutorial";
import { useHelpDraftGuard } from "@/lib/use-help-draft-guard";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

const AVATAR_SIZE = 112;
/** Height the floating share panel takes above the bottom inset. */
const SHARE_PANEL_ROOM = 116;

/** What sharing publishes: the one-to-one networking it is for, first. */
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

interface Failure {
  message: MessageKey;
  cause: Error;
  retry?: () => void;
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause));
}

/**
 * #934, #935: the participant's public profile, the one people who scan their
 * wristband read. It is edited in place, social links included; "Preview" opens
 * the pending card in the screen a scan opens. A phone can upload a CV when the
 * application did not provide one.
 */
export default function NetworkingProfileScreen() {
  // The preview is read in the reader's own appearance.
  const [previewing, setPreviewing] = useState(false);
  // From onboarding the person came to share, so sharing starts switched on; the save still asks.
  const fromOnboarding = useLocalSearchParams<{ from?: string }>().from === "onboarding";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const chromeTop = useCardChromeTop();
  const { t } = useLocale();
  const readable = useParticipantLayout("detail", true);
  const { me } = useMeContext();
  const [helperProfile, setHelperProfile] = useState<MyHelperProfile<DirectoryEntry> | null>(null);
  const [profile, setProfile] = useState<NetworkingProfile | null>(null);
  const [stored, setStored] = useState<NetworkingDraft | null>(null);
  const [draft, setDraft] = useState<NetworkingDraft | null>(null);
  // Only the first load switches sharing on: a later re-read must not undo the person's choice.
  const suggestSharing = useRef(fromOnboarding);
  const [explaining, setExplaining] = useState(false);
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [cvBusy, setCvBusy] = useState<"upload" | "remove" | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const cv = useCvViewer();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [githubAccount, setGithubAccount] = useState<GithubAccount | null>(null);
  const [linkingGithub, setLinkingGithub] = useState(false);
  const focused = useIsFocused();
  const tutorial = useFirstVisitTutorial({
    name: "profile-visibility",
    userId: me?.id,
    ready: draft !== null,
    interrupted: !focused || explaining || previewing || saving || cvBusy !== null || linkingGithub,
  });
  // One key per pending change set, so a retried save replays instead of re-applying.
  const idempotencyKey = useRef<string | null>(null);
  // The card omits projects while they are hidden; keep the last ones seen so
  // the editor can show what hiding withholds.
  const knownProjects = useRef<Pick<ProfileCardData, "projects" | "challenges">>({
    projects: [],
    challenges: [],
  });

  const apply = useCallback((next: NetworkingProfile) => {
    if (next.preview.projects.length > 0) {
      knownProjects.current = {
        projects: next.preview.projects,
        challenges: next.preview.challenges,
      };
    } else if (next.showProject) {
      knownProjects.current = { projects: [], challenges: [] };
    }
    const fresh = draftFromProfile(next);
    setProfile(next);
    setStored(fresh);
    setDraft(suggestSharing.current ? { ...fresh, directoryVisible: true } : fresh);
    suggestSharing.current = false;
  }, []);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const next = await fetchNetworkingProfile();
      apply(next);
    } catch (cause) {
      setFailure({
        message: "networkingLoadError",
        cause: asError(cause),
        retry: () => void load(),
      });
    }
  }, [apply]);

  useEffect(() => {
    void load();
  }, [load]);

  // The linked account is read on its own: the card omits it while hidden (#934).
  const loadGithub = useCallback(async () => {
    try {
      setGithubAccount(await fetchGithubAccount());
    } catch {
      // Without it the row is just absent; the rest of the profile still edits.
      setGithubAccount(null);
    }
  }, []);
  useEffect(() => {
    void loadGithub();
  }, [loadGithub]);

  async function linkGithub(selectAccount: boolean) {
    setLinkingGithub(true);
    setFailure(null);
    try {
      if (await linkGithubAccount(selectAccount)) await loadGithub();
    } catch (cause) {
      setFailure({ message: "networkingGithubLinkError", cause: asError(cause) });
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
    // Coming back must not overwrite what is still unsaved.
    if (!dirtyRef.current) void load();
  }, [load]);
  useFocusEffect(reload);

  function update(patch: Partial<NetworkingDraft>) {
    idempotencyKey.current = null;
    setFailure(null);
    setDraft((current) => current && { ...current, ...patch });
  }

  async function save(change: NetworkingDraft | null = draft) {
    if (!change || saving) return;
    setSaving(true);
    setFailure(null);
    idempotencyKey.current ??= createIdempotencyKey();
    try {
      const next = await saveNetworkingProfile(change, idempotencyKey.current);
      idempotencyKey.current = null;
      apply(next);
      void haptic("success");
      setSaved(true);
    } catch (cause) {
      setFailure({
        message: "networkingSaveError",
        cause: asError(cause),
        retry: () => void save(change),
      });
    } finally {
      setSaving(false);
    }
  }

  /** The CV file saves on its own, like the photo; only its sharing waits for Save. */
  async function changeCv(action: "upload" | "remove") {
    if (cvBusy) return;
    setFailure(null);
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
      setProfile(next);
      // Only the CV's sharing follows the file; pending text edits stay.
      const shareCv = next.cv ? next.shareCv : null;
      setStored((current) => current && { ...current, shareCv });
      setDraft((current) => current && { ...current, shareCv });
      void haptic("success");
    } catch (cause) {
      setFailure({ message: cvErrorKey(cause, action), cause: asError(cause) });
    } finally {
      setCvBusy(null);
    }
  }

  /** The upload already stored the switch; pending text edits stay. */
  function photoShown() {
    idempotencyKey.current = null;
    setStored((current) => current && { ...current, showPhoto: true });
    setDraft((current) => current && { ...current, showPhoto: true });
  }

  function confirmRemoveCv() {
    alert(t("networkingCvRemove"), undefined, [
      { text: t("cancel"), style: "cancel" },
      { text: t("remove"), style: "destructive", onPress: () => void changeCv("remove") },
    ]);
  }

  const dirty = Boolean(draft && stored && !sameDraft(draft, stored));
  const startsSharing = Boolean(draft?.directoryVisible && stored && !stored.directoryVisible);
  dirtyRef.current = dirty;
  useHelpDraftGuard(dirty, saving);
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
      <QuickAction
        icon="doc.text"
        label={t("directoryCv")}
        title={t("directoryCv")}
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
      <QuickAction
        icon="plus"
        label={t("networkingCvUpload")}
        title={t("networkingCvUpload")}
        busy={cvBusy === "upload"}
        onPress={() => void changeCv("upload")}
      />
    );
    // An application CV is read-only here; only an upload can be replaced or removed.
    const manageCv = current.cv?.source === "upload";
    const actions = (
      <View style={{ gap: 14 }}>
        {/* The scanner's tile row: their favorite and note tiles, grayed and
              inert here since they belong to whoever scans you (#934). */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={{ flex: 2, flexDirection: "row", gap: 10, opacity: 0.4 }}
          >
            <QuickAction
              icon="star"
              label={t("diaryFavourite")}
              title={t("diaryFavourite")}
              busy={false}
              onPress={() => {}}
            />
            <QuickAction
              icon="note.text"
              label={t("diaryNote")}
              title={t("diaryNote")}
              busy={false}
              onPress={() => {}}
            />
          </View>
          {cvTile}
        </View>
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
              disabled={saving}
              onChange={(socials) => update({ socials })}
            />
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
          projectsPlaceholder: t("networkingShowProject"),
          participant: attendsAsParticipant(me),
        }}
      />
    );
  }

  /** Starting to share is consent, so the save that does it first shows what it publishes. */
  function confirm() {
    if (!startsSharing) return void save();
    alert(t("networkingShare"), t("networkingAudience"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("networkingShareAction"), onPress: () => void save() },
    ]);
  }

  function shareStatus(): MessageKey {
    if (startsSharing) return "networkingShareOnConfirm";
    if (draft?.directoryVisible) return "networkingShared";
    return stored?.directoryVisible ? "networkingStopOnConfirm" : "networkingNotShared";
  }

  const shareBand = Math.max(space.lg, insets.bottom) + SHARE_PANEL_ROOM;
  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <RisingFormCard closed={saved} dirty={dirty} onClosed={() => router.back()}>
        <FormCard
          ambient={
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <ActivityBackdrop dark type="workshop" vivid />
            </View>
          }
          headerBackdrop={<ActivityBackdrop dark type="workshop" vivid />}
          closeDisabled={saving}
          contentKind="detail"
          contentRoom={SHARE_PANEL_ROOM}
          onClose={() => router.back()}
          onSave={confirm}
          overlay={
            <>
              {profile && draft && stored && process.env.EXPO_OS !== "android" ? (
                <TopEdgeBlur dark edge="bottom" height={shareBand} />
              ) : null}
              {profile && draft && stored ? (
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
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...type.body, color: colors.onBackdrop }}>
                        {t("networkingShare")}
                      </Text>
                      <Text
                        accessibilityLiveRegion="polite"
                        style={{ ...type.footnote, color: colors.onBackdropSecondary }}
                      >
                        {t(shareStatus())}
                      </Text>
                      <PressableFeedback
                        accessibilityRole="button"
                        feedback="opacity"
                        hitSlop={8}
                        onPress={() => setExplaining(true)}
                        style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
                      >
                        <Text
                          style={{ ...type.footnote, color: colors.onBackdrop, fontWeight: "600" }}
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
                    <PressableFeedback
                      accessibilityRole="button"
                      feedback="opacity"
                      haptic="light"
                      hitSlop={10}
                      onPress={() => setPreviewing(true)}
                      style={{
                        justifyContent: "center",
                        minHeight: 44,
                        paddingHorizontal: space.xs,
                      }}
                    >
                      <Text
                        style={{ ...type.footnote, color: colors.onBackdrop, fontWeight: "600" }}
                      >
                        {t("networkingPreview")}
                      </Text>
                    </PressableFeedback>
                    <AppSwitch
                      accessibilityLabel={t("networkingShare")}
                      value={Boolean(draft.directoryVisible)}
                      disabled={saving}
                      onValueChange={(directoryVisible) => update({ directoryVisible })}
                      style={SWITCH_IN_ROW_STYLE}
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
                <Pressable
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
                    {t("networkingShare")}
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
                  <PressableFeedback
                    accessibilityRole="button"
                    feedback="opacity"
                    onPress={() => setExplaining(false)}
                    style={{
                      alignItems: "center",
                      backgroundColor: colors.onBackdropCard,
                      borderRadius: radius.full,
                      height: 50,
                      justifyContent: "center",
                      marginTop: space.sm,
                    }}
                  >
                    <Text style={{ ...type.callout, color: colors.onBackdrop, fontWeight: "700" }}>
                      {t("close")}
                    </Text>
                  </PressableFeedback>
                </GlassView>
              </Modal>
              <Modal
                animationType="slide"
                onRequestClose={() => setPreviewing(false)}
                visible={previewing}
              >
                {/* The scanner's screen is an ordinary page, not this wash. */}
                <InkContext.Provider value={PAGE_INK}>
                  {previewing && profile && draft && stored ? (
                    <View style={{ backgroundColor: colors.background, flex: 1 }}>
                      <PersonProfileScreen
                        preview={{
                          person: scannedEntry(profile, draft),
                          onClose: () => setPreviewing(false),
                        }}
                      />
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
                        <GlassView
                          colorScheme="auto"
                          glassEffectStyle="regular"
                          isInteractive
                          style={{ borderRadius: radius.full, overflow: "hidden" }}
                        >
                          <PressableFeedback
                            accessibilityRole="button"
                            accessibilityLabel={t("networkingPreviewExit")}
                            feedback="opacity"
                            haptic="light"
                            onPress={() => setPreviewing(false)}
                            style={{
                              justifyContent: "center",
                              minHeight: 48,
                              paddingHorizontal: space.xl,
                            }}
                          >
                            <Text
                              style={{ ...type.callout, color: colors.label, fontWeight: "700" }}
                            >
                              {t("networkingPreviewExit")}
                            </Text>
                          </PressableFeedback>
                        </GlassView>
                      </View>
                    </View>
                  ) : null}
                </InkContext.Provider>
              </Modal>
              {cv.viewer}
              <ProfileVisibilityTutorial visible={tutorial.visible} onDismiss={tutorial.dismiss} />
            </>
          }
          saveDisabled={saving || !dirty || cvBusy !== null || photoBusy}
          saveLabel={t(startsSharing ? "networkingShareAction" : "save")}
          saving={saving}
          scrollTestID="networking-profile-scroll"
          title={t("networkingTitle")}
        >
          <DriftingSymbol name="person.2" top={chromeTop} />
          {profile && draft && stored ? (
            <>
              <View style={{ gap: 24 }}>{renderCard(profile, draft)}</View>
              {/* H61: helpers extend this same profile; their help desk settings follow it. */}
              <HelperProfileSection onProfileChange={setHelperProfile} />
            </>
          ) : failure?.message === "networkingLoadError" ? null : (
            <RequestFeedback loading />
          )}

          {failure ? (
            <RequestFeedback
              error={failure.cause}
              message={t(failure.message)}
              onRetry={failure.retry}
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
