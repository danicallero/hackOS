import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { useCvViewer } from "@/components/cv-viewer";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { ImmersiveHeader } from "@/components/form-modal-sections";
import { GlassView } from "@/components/glass-view";
import { HelperProfileSection } from "@/components/help-desk/helper-profile-section";
import { HelperCompany, RoleBadge } from "@/components/help-desk/rows";
import {
  AppSwitch,
  FloatingGlassButton,
  Section,
  Separator,
  SWITCH_IN_ROW_STYLE,
} from "@/components/native-ui";
import { PersonAvatar } from "@/components/person-avatar";
import { PersonProfileScreen } from "@/components/person-profile-screen";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProfileCard, type ProfileCardData } from "@/components/profile-card";
import { QuickAction, VisibilityToggle } from "@/components/profile-parts";
import { ProfilePhotoMenu } from "@/components/profile-photo-menu";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SocialLinksEditor } from "@/components/social-links-editor";
import { SymbolView } from "@/components/symbol";
import { useDarkAppearance } from "@/components/use-dark-appearance";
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
import { cvErrorKey, deleteCv, pickCv, uploadCv } from "@/lib/profile-cv";
import { colors, radius, space, type } from "@/theme";
import { useScreenGutter } from "@/theme/layout";

const AVATAR_SIZE = 112;

/** What sharing publishes: the one-to-one networking it is for, first. */
const NOTICE = [
  {
    icon: "qrcode.viewfinder",
    title: "networkingNoticeScanTitle",
    body: "networkingNoticeScanBody",
  },
  { icon: "tv", title: "networkingNoticeScreensTitle", body: "networkingNoticeScreensBody" },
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
 * badge read. It opens as that card exactly as scanners see it; the pencil
 * edits it in place with the same layout. The "share" switch is always
 * reachable: in the preview it saves on its own, while editing it is part of
 * the pending change, including social links. A phone can upload a CV when
 * the application did not provide one.
 */
export default function NetworkingProfileScreen() {
  // The preview is read in the reader's own appearance.
  const [previewing, setPreviewing] = useState(false);
  useDarkAppearance(!previewing);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const gutter = useScreenGutter();
  const { me } = useMeContext();
  const [helperProfile, setHelperProfile] = useState<MyHelperProfile<DirectoryEntry> | null>(null);
  const [profile, setProfile] = useState<NetworkingProfile | null>(null);
  const [stored, setStored] = useState<NetworkingDraft | null>(null);
  const [draft, setDraft] = useState<NetworkingDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const editingRef = useRef(false);
  editingRef.current = editing;
  const [saving, setSaving] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [cvBusy, setCvBusy] = useState<"upload" | "remove" | null>(null);
  const cv = useCvViewer();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [githubAccount, setGithubAccount] = useState<GithubAccount | null>(null);
  const [linkingGithub, setLinkingGithub] = useState(false);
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
    setDraft(fresh);
  }, []);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const next = await fetchNetworkingProfile();
      apply(next);
      // Nothing shared yet: the useful first step is filling it in.
      if (!next.directoryVisible) setEditing(true);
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
    if (!editingRef.current) void load();
  }, [load]);
  useFocusEffect(reload);

  function update(patch: Partial<NetworkingDraft>) {
    idempotencyKey.current = null;
    setFailure(null);
    setDraft((current) => current && { ...current, ...patch });
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setFailure(null);
    idempotencyKey.current ??= createIdempotencyKey();
    try {
      const next = await saveNetworkingProfile(draft, idempotencyKey.current);
      idempotencyKey.current = null;
      apply(next);
      setEditing(false);
      void haptic("success");
    } catch (cause) {
      setFailure({
        message: "networkingSaveError",
        cause: asError(cause),
        retry: () => void save(),
      });
    } finally {
      setSaving(false);
    }
  }

  /** The preview's switch saves at once; a failure puts it back. */
  async function toggleShare(directoryVisible: boolean) {
    if (!stored || togglingShare) return;
    const before = stored;
    setTogglingShare(true);
    setFailure(null);
    setStored({ ...stored, directoryVisible });
    try {
      apply(await saveNetworkingProfile({ ...before, directoryVisible }, createIdempotencyKey()));
      void haptic("selection");
    } catch (cause) {
      setStored(before);
      setFailure({ message: "networkingSaveError", cause: asError(cause) });
    } finally {
      setTogglingShare(false);
    }
  }

  function startEditing() {
    if (!stored) return;
    idempotencyKey.current = null;
    setFailure(null);
    setDraft(stored);
    setEditing(true);
  }

  function stopEditing() {
    idempotencyKey.current = null;
    setFailure(null);
    setDraft(stored);
    setEditing(false);
    setPreviewing(false);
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

  function confirmRemoveCv() {
    alert(t("networkingCvRemove"), undefined, [
      { text: t("cancel"), style: "cancel" },
      { text: t("remove"), style: "destructive", onPress: () => void changeCv("remove") },
    ]);
  }

  const dirty = Boolean(draft && stored && !sameDraft(draft, stored));
  const fullName = me ? [me.name, me.surname].filter(Boolean).join(" ") || me.email : "";

  function openCv() {
    if (!profile?.cv) return;
    cv.open(fullName, editing ? OWN_CV_PATH : (profile.preview.cvUrl ?? OWN_CV_PATH));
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
      photoUrl: form.showPhoto ? (current.preview.photoUrl ?? me?.image ?? null) : null,
      headline: form.headline.trim() || null,
      bio: form.bio.trim() || null,
      locationNote: form.locationNote.trim() || null,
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
    let cvTile: ReactNode = null;
    if (editing) {
      cvTile = hasCv ? (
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
    } else if (current.preview.cvUrl) {
      cvTile = (
        <QuickAction
          icon="doc.text"
          label={t("directoryCv")}
          title={t("directoryCv")}
          busy={cv.opening}
          onPress={openCv}
        />
      );
    }
    // An application CV is read-only here; only an upload can be replaced or removed.
    const manageCv = editing && current.cv?.source === "upload";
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
          {cvTile ?? <View style={{ flex: 1 }} />}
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

    if (!editing) {
      const preview = helperProfile
        ? { ...current.preview, helpTopics: helperProfile.topics }
        : current.preview;
      return (
        <ProfileCard
          data={preview}
          identityAccessory={
            helperProfile ? <RoleBadge role={helperProfile.preview.visibleRoleName} /> : undefined
          }
          beforeCategories={
            helperProfile ? <HelperCompany helper={helperProfile.preview} /> : undefined
          }
          avatar={
            <PersonAvatar
              userId={preview.userId}
              size={AVATAR_SIZE}
              name={preview.displayName}
              uri={preview.photoUrl}
            />
          }
          actions={actions}
        />
      );
    }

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
        }}
      />
    );
  }

  const shared = editing ? draft?.directoryVisible : stored?.directoryVisible;

  /** Turning sharing on is consent, so what it publishes is read first. */
  function askShare(directoryVisible: boolean) {
    const apply = () =>
      editing ? update({ directoryVisible }) : void toggleShare(directoryVisible);
    if (!directoryVisible) return apply();
    alert(t("networkingShare"), t("networkingAudience"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("networkingShareAction"), onPress: apply },
    ]);
  }

  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <StatusBar style="light" />
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <ActivityBackdrop dark type="workshop" vivid />
        </View>
        <ScrollView
          testID="networking-profile-scroll"
          style={{
            flex: 1,
          }}
          alwaysBounceVertical
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            gap: 22,
            paddingVertical: 16,
            width: "100%",
            paddingHorizontal: gutter,
            // Room to scroll the last field clear of the floating share panel.
            paddingBottom: Math.max(32, insets.bottom + 16) + 96,
            paddingTop: insets.top + 60,
          }}
        >
          <DriftingSymbol name="person.2" top={insets.top} />
          {profile && draft && stored ? (
            <>
              <View style={{ gap: 24 }}>{renderCard(profile, editing ? draft : stored)}</View>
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
        </ScrollView>
        <ImmersiveHeader
          ambient={<ActivityBackdrop dark type="workshop" vivid />}
          grabber={false}
          ink={BACKDROP_INK}
          title={t("networkingTitle")}
          top={insets.top}
        />
        {profile && draft && stored ? (
          <View
            pointerEvents="box-none"
            style={{
              bottom: Math.max(space.lg, insets.bottom),
              left: gutter,
              position: "absolute",
              right: gutter,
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
                <PressableFeedback
                  accessibilityRole="button"
                  feedback="opacity"
                  hitSlop={8}
                  onPress={() => setExplaining(true)}
                  style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
                >
                  <Text style={{ ...type.footnote, color: colors.onBackdropSecondary }}>
                    {t("networkingShareMore")}
                  </Text>
                  <SymbolView
                    accessible={false}
                    name="chevron.right"
                    size={11}
                    tintColor={colors.onBackdropSecondary}
                  />
                </PressableFeedback>
              </View>
              <PressableFeedback
                accessibilityRole="button"
                feedback="opacity"
                haptic="light"
                hitSlop={6}
                onPress={() => setPreviewing(true)}
                style={{
                  alignItems: "center",
                  backgroundColor: colors.onBackdropCard,
                  borderRadius: radius.full,
                  height: 34,
                  justifyContent: "center",
                  paddingHorizontal: space.md,
                }}
              >
                <Text style={{ ...type.footnote, color: colors.onBackdrop, fontWeight: "700" }}>
                  {t("networkingPreview")}
                </Text>
              </PressableFeedback>
              <AppSwitch
                accessibilityLabel={t("networkingShare")}
                value={Boolean(shared)}
                disabled={saving || togglingShare}
                onValueChange={askShare}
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
                  <Text selectable style={{ ...type.subhead, color: colors.onBackdropSecondary }}>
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
              <PersonProfileScreen
                preview={{
                  person: scannedEntry(profile, editing ? draft : stored),
                  onClose: () => setPreviewing(false),
                }}
              />
            ) : null}
          </InkContext.Provider>
        </Modal>
        {cv.viewer}

        <FloatingGlassButton
          top={insets.top}
          side="left"
          icon="xmark"
          accessibilityLabel={editing ? t("cancel") : t("back")}
          disabled={saving}
          onPress={() => (editing ? stopEditing() : router.back())}
        />
        {editing ? (
          <FloatingGlassButton
            top={insets.top}
            side="right"
            icon="checkmark"
            tintColor={colors.accent}
            accessibilityLabel={t("save")}
            accessibilityState={{ busy: saving }}
            disabled={saving || !dirty || cvBusy !== null}
            onPress={() => void save()}
          />
        ) : (
          <FloatingGlassButton
            top={insets.top}
            side="right"
            icon="pencil"
            accessibilityLabel={t("networkingEdit")}
            disabled={!stored || togglingShare}
            onPress={startEditing}
          />
        )}
      </View>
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
