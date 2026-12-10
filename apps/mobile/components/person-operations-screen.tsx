import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { BadgeLinkActions } from "@/components/badge-link-actions";
import { BadgeReplacementDialog } from "@/components/badge-replacement-dialog";
import { InkContext, PAGE_INK } from "@/components/form-ink";
import { EmptyState, InfoRow, Section, Separator } from "@/components/native-ui";
import { NfcReader } from "@/components/nfc-reader";
import { PersonAvatar } from "@/components/person-avatar";
import { PersonProfileShell, profileWidths } from "@/components/person-profile-shell";
import { formatMinutes, PresenceManagement } from "@/components/presence-management";
import { PressableFeedback } from "@/components/pressable-feedback";
import { QrCamera } from "@/components/QrCamera";
import { QrCameraModal } from "@/components/qr-camera-modal";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScannerCodeEntry } from "@/components/scanner-code-entry";
import { SideBleed } from "@/components/side-bleed";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import { errorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { mascotBackgroundRgb } from "@/lib/mascot-avatar";
import { useMeContext } from "@/lib/me-context";
import { transparentDetailHeaderOptions } from "@/lib/navigation";
import type { PresenceDivergence } from "@/lib/presence-timeline";
import { personSeed } from "@/lib/profile-seed";
import { iconForRole, roleDisplayName } from "@/lib/role-filters";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { scanOutcomeHaptic } from "@/lib/scan-haptics";
import { enqueueLocalScan, findPersonById, pendingScans } from "@/lib/scanner-db";
import { scannerFetch } from "@/lib/scanner-request";
import { submitScannerMutation } from "@/lib/scanner-sync";
import type { ScannerPerson, ScannerSnapshot, ScanPayload } from "@/lib/scanner-types";
import { useSideRegion } from "@/lib/side-region";
import { isPadIdiom } from "@/lib/tabs";
import { useNfcSupported } from "@/lib/use-nfc-supported";
import { usePresenceSummary } from "@/lib/use-presence-summary";
import { useScannerSync } from "@/lib/use-scanner";
import { useTrueTopScroll } from "@/lib/use-true-top-scroll";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { radius, type } from "@/theme";
import { colors } from "@/theme/colors";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { profileHeroMargins, SCAN_DETAIL_TOP_GAP } from "@/theme/layout-scan-pane";
import { useOperatorListColumn } from "@/theme/layout-screens";

interface PersonDetails extends ScannerPerson {
  shirtSize?: string | null;
  currentBadge?: string | null;
}

const CONTENT_PADDING = 16;
// Transparent native headers do not reserve space on Android. Keep the first
// profile row below the status bar and native header there; iOS handles the
// same inset through `contentInsetAdjustmentBehavior="automatic"`.
const ANDROID_HEADER_CLEARANCE = 68;

/**
 * H22's action panel revealed by swiping the current-badge row, matching
 * the OS notification center's swipe-to-clear gesture: the badge is only replaced/removed on the
 * deliberate follow-up tap, never by the swipe distance alone. This is the
 * last row in its section, so only its bottom-right corner is rounded to
 * match the section's own clip.
 */
function AccreditationRevealActions({
  onReplace,
  onDelete,
}: {
  onReplace: () => void;
  onDelete: () => void;
}) {
  const { t } = useLocale();
  return (
    <View style={{ flexDirection: "row", height: "100%" }}>
      <PressableFeedback
        feedback="scale"
        accessibilityRole="button"
        accessibilityLabel={t("personReplaceBadge")}
        onPress={() => {
          void haptic("light");
          onReplace();
        }}
        style={{
          alignItems: "center",
          backgroundColor: colors.accent,
          gap: 4,
          height: "100%",
          justifyContent: "center",
          paddingHorizontal: 16,
        }}
      >
        <SymbolView name="wave.3.right" tintColor="white" size={16} accessible={false} />
        <Text style={{ ...type.caption, color: "white", fontWeight: "700" }}>
          {t("personReplaceBadge")}
        </Text>
      </PressableFeedback>
      <PressableFeedback
        feedback="scale"
        accessibilityRole="button"
        accessibilityLabel={t("personDeleteBadge")}
        onPress={() => {
          void haptic("warning");
          onDelete();
        }}
        style={{
          alignItems: "center",
          backgroundColor: colors.destructive,
          gap: 4,
          height: "100%",
          justifyContent: "center",
          paddingHorizontal: 16,
        }}
      >
        <SymbolView name="trash.fill" tintColor="white" size={16} accessible={false} />
        <Text style={{ ...type.caption, color: "white", fontWeight: "700" }}>
          {t("personDeleteBadge")}
        </Text>
      </PressableFeedback>
    </View>
  );
}

type PersonLoadState = "loading" | "ready" | "missing" | "error";

/**
 * The badge shown in the top-right corner reflects the current role-derived
 * event entitlement. Application status and role labels remain useful
 * context, but neither grants admission by itself.
 */
function personRolePill(
  person: ScannerPerson,
  t: ReturnType<typeof useLocale>["t"],
): { icon: SymbolViewProps["name"]; label: string; tone: "accent" | "warning" } | null {
  const normalizedRole = person.role?.toLocaleLowerCase() ?? null;
  if (!person.eventAccess)
    return {
      icon: "exclamationmark.circle.fill",
      label: t("scannerNoEventAccess"),
      tone: "warning",
    };
  if (person.hasCapabilities || person.isEnterpriseJudge) {
    return {
      icon: iconForRole(person.role),
      label: roleDisplayName(person.role, t),
      tone: "accent",
    };
  }
  if (normalizedRole === "sponsor" || normalizedRole === "mentor") {
    return { icon: iconForRole(person.role), label: person.role as string, tone: "accent" };
  }
  // Participant, a custom attendee role, or no visible role at all.
  return normalizedRole === "participant" && person.confirmed
    ? null
    : { icon: iconForRole(person.role), label: roleDisplayName(person.role, t), tone: "accent" };
}

/** The role badge: the role's symbol and name on a tinted capsule, larger than a list chip. */
function RolePill({
  icon,
  label,
  tone,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  tone: "accent" | "warning";
}) {
  const foreground = tone === "warning" ? colors.onWarningSurface : colors.onAccentSurface;
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: tone === "warning" ? colors.warningSurface : colors.accentSurface,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
    >
      <SymbolView accessible={false} name={icon} size={15} tintColor={foreground} />
      <Text
        numberOfLines={1}
        selectable
        style={{ color: foreground, fontSize: type.subhead.fontSize, fontWeight: "700" }}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * One person's operations profile. As a route it owns its native header and reads the person from
 * the route params; `embedded` (the right pane of the two-pane Scanner) takes the person as props,
 * leaves the header to the host and clears the host's top band through `topInset`.
 */
export function PersonOperationsScreen({
  embedded = false,
  focusLogId: focusLogIdProp,
  focusSource: focusSourceProp,
  onScrollOffset,
  topInset = 0,
  userId: userIdProp,
}: {
  embedded?: boolean;
  focusLogId?: string;
  focusSource?: string;
  onScrollOffset?: (offset: number) => void;
  topInset?: number;
  userId?: number;
} = {}) {
  const accessibilityText = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const listColumn = useOperatorListColumn();
  const params = useLocalSearchParams<{
    id: string;
    focusLogId?: string;
    focusSource?: string;
  }>();
  const focusLogId = embedded ? focusLogIdProp : params.focusLogId;
  const focusSource = embedded ? focusSourceProp : params.focusSource;
  const userId = embedded && userIdProp !== undefined ? userIdProp : Number(params.id);
  const router = useRouter();
  const navigation = useNavigation();
  const pathname = usePathname();
  const { language, t } = useLocale();
  const nfcSupported = useNfcSupported();
  const insets = useSafeAreaInsets();
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const sideInsets = useSideInsets();
  const scrollRef = useRef<ScrollView>(null);
  const scrollViewportRef = useRef<View>(null);
  const scrollOffsetRef = useRef(0);
  // Pull-down distance past the true top, so the ambient hero stays pinned through the bounce.
  const heroOverscroll = useSharedValue(0);
  const heroTopRef = useRef<number | null>(null);
  const heroDraggedRef = useRef(false);
  const autoScrolledFocusRef = useRef<string | null>(null);
  const [badgeReaderVisible, setBadgeReaderVisible] = useState(false);
  const [badgeCodeMethod, setBadgeCodeMethod] = useState<"manual" | "qr" | null>(null);
  const [badgeReplacementVisible, setBadgeReplacementVisible] = useState(false);
  const badgeInputOpen = badgeReaderVisible || badgeCodeMethod !== null || badgeReplacementVisible;
  const [scrolled, setScrolled] = useState(false);

  useLayoutEffect(() => {
    // Embedded, the host screen owns the header options.
    if (!embedded) navigation.setOptions(transparentDetailHeaderOptions);
  }, [embedded, navigation]);

  const sideRegion = useSideRegion();
  const dark = useColorScheme() === "dark";
  const avatarSize = isPadIdiom() ? 144 : 112;
  const trueTop = useTrueTopScroll(scrollRef);
  const { me } = useMeContext();
  const ownerUserId = me?.id;
  const sync = useScannerSync();
  const capabilities = new Set(me?.capabilities ?? []);
  const admin = capabilities.has("*");
  const canAccredit = admin || capabilities.has(CAPABILITIES.ACCREDIT_SCAN);
  const canPresence = admin || capabilities.has(CAPABILITIES.PRESENCE_SCAN);
  const focusLogIdNumber = focusLogId ? Number(focusLogId) : Number.NaN;
  const focusSignal: { id: number; source: "door" | "activity" } | undefined =
    Number.isInteger(focusLogIdNumber) && focusLogIdNumber > 0
      ? focusSource === "door"
        ? { id: focusLogIdNumber, source: "door" }
        : focusSource === "activity"
          ? { id: focusLogIdNumber, source: "activity" }
          : undefined
      : undefined;
  const focusSignalKey = focusSignal ? `${focusSignal.source}:${focusSignal.id}` : null;
  const scrollToFocusedSignal = useCallback(
    (target: View) => {
      if (!focusSignalKey || autoScrolledFocusRef.current === focusSignalKey) return;

      requestAnimationFrame(() => {
        if (autoScrolledFocusRef.current === focusSignalKey) return;
        target.measureInWindow((_targetX, targetY) => {
          scrollViewportRef.current?.measureInWindow((_viewportX, viewportY) => {
            const headerClearance = embedded
              ? topInset + SCAN_DETAIL_TOP_GAP
              : process.env.EXPO_OS === "ios"
                ? insets.top + 68
                : insets.top + 16;
            const targetOffset = scrollOffsetRef.current + targetY - viewportY - headerClearance;
            scrollRef.current?.scrollTo({
              animated: true,
              y: Math.max(0, targetOffset),
            });
            autoScrolledFocusRef.current = focusSignalKey;
          });
        });
      });
    },
    [embedded, focusSignalKey, insets.top, topInset],
  );
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const fullName = person
    ? [person.name, person.surname].filter(Boolean).join(" ") ||
      t("personFallbackName", { id: String(userId) })
    : t("personFallbackName", { id: String(userId) });
  useLayoutEffect(() => {
    // Keep a standalone route's hidden native title as the previous-page label.
    // Embedded pane profiles leave the Scanner's title and back-label untouched.
    if (!embedded && person) navigation.setOptions({ title: fullName, headerTitle: "" });
  }, [embedded, fullName, navigation, person]);
  const [detailsPending, setDetailsPending] = useState(false);
  // The hero spans the viewport while the content keeps its readable column.
  const [viewportWidth, setViewportWidth] = useState(profileWidths.viewport);
  const [headerWidth, setHeaderWidth] = useState(profileWidths.header);
  // H44/H48: the photo's colors, or the assigned mascot's color without one.
  const noPhotoTint = mascotBackgroundRgb(userId);
  const seed = personSeed(userId);
  const nameColor = useImageHeroForeground(person?.photoUrl ?? seed?.photoUrl, dark, noPhotoTint);
  const [loadState, setLoadState] = useState<PersonLoadState>("loading");
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [attendeeRole, setAttendeeRole] = useState<"participant" | "mentor" | null>(null);
  const [busy, setBusy] = useState(false);
  const badgeMutationInFlight = useRef(false);
  // Server-side last door log, reported by the presence timeline below —
  // the local snapshot alone can lag behind manual edits or other devices.
  const [serverDoor, setServerDoor] = useState<{ kind: "in" | "out"; at: string } | null>(null);
  const onDoorState = useCallback(
    (state: { kind: "in" | "out"; at: string } | null) => setServerDoor(state),
    [],
  );
  // Whether the door-only register's suggestion diverges from what activity
  // signals show (e.g. an activity opened a session with no door entry
  // behind it, or a past session timed out uncredited) — see
  // lib/presence-timeline.ts's detectPresenceDivergence for the exact rules.
  const [divergence, setDivergence] = useState<PresenceDivergence>({
    primaryOverride: null,
    secondary: null,
  });
  const {
    timeline,
    guaranteedMinutes,
    refresh: refreshPresence,
  } = usePresenceSummary({
    userId,
    refreshKey: sync.lastSync ?? undefined,
    onDoorState,
    onDivergence: setDivergence,
  });
  const profileRequest = useRef(0);
  const snapshotRef = useRef(sync.serverSnapshot);
  snapshotRef.current = sync.serverSnapshot;
  const load = useCallback(
    async (snapshot?: ScannerSnapshot) => {
      const request = ++profileRequest.current;
      setLoadError(null);
      setLoadState((current) => (current === "ready" ? current : "loading"));
      try {
        // Once the network has answered, it is authoritative. Do not reject a
        // valid online profile merely because the disposable SQLite backup is
        // empty, locked, or unavailable.
        const currentSnapshot = snapshot ?? snapshotRef.current;
        const local = currentSnapshot
          ? (currentSnapshot.people.find((candidate) => candidate.userId === userId) ?? null)
          : await findPersonById(userId);
        if (request !== profileRequest.current) return;
        if (!local) {
          setPerson(null);
          setLoadState("missing");
          return;
        }

        // The roster already has the person: draw it now and let the accreditation lookup
        // fill DNI, shirt and badge when it answers, instead of holding the page for it.
        setPerson((current) => current ?? local);
        setLoadState("ready");
        if (canAccredit) {
          setDetailsPending(true);
          try {
            const details = await scannerFetch<PersonDetails>("/api/accreditation/lookup-user", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ userId }),
            });
            // Single setPerson call with the fully-merged result: setting the
            // local-only snapshot first and the enriched one after causes a
            // visible flicker as dni/shirtSize/badge briefly disappear and
            // reappear on every periodic sync.
            if (request !== profileRequest.current) return;
            setPerson({
              ...local,
              ...details,
              badgeId: details.currentBadge === undefined ? local.badgeId : details.currentBadge,
            });
            setLoadState("ready");
            return;
          } catch {
            /* Fall through to the local-only card, e.g. while offline. */
          } finally {
            if (request === profileRequest.current) setDetailsPending(false);
          }
        }
        if (request !== profileRequest.current) return;
        setPerson(local);
        setLoadState("ready");
      } catch (cause) {
        if (request !== profileRequest.current) return;
        setLoadError(cause instanceof Error ? cause : new Error(t("requestError")));
        setLoadState("error");
      }
    },
    [canAccredit, t, userId],
  );

  // The snapshot is re-published only when the roster changed, so this reloads when something did.
  useEffect(() => {
    void sync.serverSnapshot;
    void load();
  }, [load, sync.serverSnapshot]);

  // H22–H26: a pushed presence editor may write while this screen is blurred.
  const hasFocused = useRef(false);
  const loadOnReturn = useRef(load);
  loadOnReturn.current = load;
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) void loadOnReturn.current();
      hasFocused.current = true;
    }, []),
  );

  async function saveBadge(
    nextBadge: string,
    attendeeRole?: "participant" | "mentor",
    claimFailed = false,
  ) {
    if (!person || ownerUserId === undefined || !nextBadge || badgeMutationInFlight.current) return;
    badgeMutationInFlight.current = true;
    setBusy(true);
    const currentBadge = person.badgeId;
    const payload: ScanPayload = currentBadge
      ? {
          kind: "badge_rotation",
          userId,
          currentBadgeId: currentBadge,
          newBadgeId: nextBadge,
          reason: t("badgeReplacementReason"),
          assignedAt: new Date().toISOString(),
        }
      : {
          kind: "accreditation_user",
          userId,
          badgeId: nextBadge,
          method: "manual",
          attendeeRole,
          assignedAt: new Date().toISOString(),
        };
    // H22/H23: close badge input before storage/network work to avoid duplicate assignment.
    setBadgeReaderVisible(false);
    setBadgeCodeMethod(null);
    setAttendeeRole(null);
    try {
      const result = await submitScannerMutation(payload, ownerUserId);
      if (result.state === "acknowledged" || currentBadge) {
        setPerson((current) =>
          current ? { ...current, badgeId: nextBadge, currentBadge: nextBadge } : current,
        );
      }
      void scanOutcomeHaptic(result.state === "acknowledged" ? "accepted" : "queued");
      // Refresh the authoritative snapshot after an online mutation. A local
      // cache failure is intentionally contained by useScannerSync, so it
      // cannot turn a successful server assignment into an error state.
      await sync.refreshLocal();
      void sync.sync().then((snapshot) => snapshot && load(snapshot));
      if (claimFailed) alert(t("personLinkBadge"), t("scannerNfcWriteFailed"));
    } catch (cause) {
      void scanOutcomeHaptic("rejected");
      const message = errorText(cause, t, t("requestError"));
      alert(cause instanceof ApiError ? t("scannerBusinessRejected") : t("requestError"), message);
    } finally {
      badgeMutationInFlight.current = false;
      setBusy(false);
    }
  }

  function beginBadgeAction(method: "nfc" | "manual" | "qr" = "nfc") {
    if (!person || busy || badgeReaderVisible || badgeCodeMethod || badgeMutationInFlight.current)
      return;
    if (!person.badgeId && person.role == null) {
      alert(t("accreditationChooseRole"), t("accreditationChooseRoleBody"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("roleParticipant"),
          onPress: () => {
            setAttendeeRole("participant");
            chooseBadgeMethod(method);
          },
        },
        {
          text: t("roleMentor"),
          onPress: () => {
            setAttendeeRole("mentor");
            chooseBadgeMethod(method);
          },
        },
      ]);
      return;
    }
    if (!person.eventAccess) {
      alert(t("scannerNoEventAccess"), t("personNoEventAccessWarning"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("continueAnyway"),
          style: "destructive",
          onPress: () => chooseBadgeMethod(method),
        },
      ]);
      return;
    }
    chooseBadgeMethod(method);
  }

  function chooseBadgeMethod(method: "nfc" | "manual" | "qr") {
    if (method === "nfc" && nfcSupported) setBadgeReaderVisible(true);
    else if (method === "nfc") return;
    else setBadgeCodeMethod(method);
  }

  function confirmReplaceBadge() {
    if (!person?.badgeId || busy || badgeInputOpen || badgeMutationInFlight.current) return;
    if (Platform.OS === "android") {
      setBadgeReplacementVisible(true);
      return;
    }
    alert(
      t("personReplaceBadge"),
      t("personReplaceBadgeMethod"),
      [
        { text: t("personScanBadgeCode"), onPress: () => beginBadgeAction("qr") },
        ...(nfcSupported
          ? [
              {
                text: t("scannerNfcScan"),
                isPreferred: true,
                onPress: () => beginBadgeAction("nfc"),
              },
            ]
          : []),
        { text: t("cancel"), style: "cancel" },
      ],
      { cancelable: true },
    );
  }

  function confirmRemoveBadge() {
    if (!person?.badgeId || ownerUserId === undefined || busy) return;
    alert(t("personDeleteBadge"), t("personDeleteBadgeBody", { badge: person.badgeId }), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete"),
        style: "destructive",
        onPress: () =>
          void (async () => {
            if (badgeMutationInFlight.current) return;
            badgeMutationInFlight.current = true;
            setBusy(true);
            try {
              const result = await submitScannerMutation(
                {
                  kind: "badge_removal",
                  userId,
                  currentBadgeId: person.badgeId!,
                  reason: t("badgeRemovalReason"),
                },
                ownerUserId,
              );
              await sync.refreshLocal();
              void sync.sync().then((snapshot) => snapshot && load(snapshot));
              if (result.state === "acknowledged") {
                setPerson((current) =>
                  current ? { ...current, badgeId: null, currentBadge: null } : current,
                );
              }
              void haptic(result.state === "acknowledged" ? "warning" : "light");
            } catch (cause) {
              void haptic("error");
              alert(t("scannerBusinessRejected"), errorText(cause, t, t("requestError")));
            } finally {
              badgeMutationInFlight.current = false;
              setBusy(false);
            }
          })(),
      },
    ]);
  }

  async function synchronizePresenceScan(scanId: string) {
    if (ownerUserId === undefined) return;
    try {
      const snapshot = await sync.sync();
      // The offline queue fails 4xx replays permanently (e.g. an entry while
      // a session is already open) — without this check the rejection is
      // invisible and the log just never appears.
      const stored = (await pendingScans(ownerUserId)).find((scan) => scan.id === scanId);
      if (stored?.status === "failed") {
        void scanOutcomeHaptic("rejected");
        alert(t("presenceScanRejectedTitle"), stored.lastError ?? t("presenceScanRejectedBody"));
      } else if (stored?.status === "acknowledged") {
        void scanOutcomeHaptic("accepted");
      } else {
        void scanOutcomeHaptic("queued");
      }
      if (snapshot) await load(snapshot);
      await refreshPresence();
    } catch (cause) {
      alert(t("requestError"), errorText(cause, t, t("requestError")));
    }
  }

  async function registerPresence(direction: "in" | "out") {
    if (!person?.badgeId || ownerUserId === undefined || busy) return;
    const scannedAt = new Date();
    setBusy(true);
    try {
      const scanId = await enqueueLocalScan(
        {
          kind: "presence",
          badgeId: person.badgeId,
          direction,
          scannedAt: scannedAt.toISOString(),
        },
        ownerUserId,
      );
      setPerson({
        ...person,
        lastPresenceKind: direction,
        lastPresenceAt: scannedAt.toISOString(),
      });
      await sync.refreshLocal();
      void synchronizePresenceScan(scanId);
    } finally {
      setBusy(false);
    }
  }

  // For the activity-open divergence only: the door-only scan endpoint
  // above would reject either half of this (no door session exists for it
  // to open or close), but the unrestricted signal endpoint — the same one
  // "Add event" already uses — has no such gate. Runs inline, right from
  // this screen, using the same durable queue as the full editor (H24).
  async function createPresenceSignal(kind: "in" | "out", occurredAt: Date) {
    if (ownerUserId === undefined) return;
    setBusy(true);
    try {
      const scanId = await enqueueLocalScan(
        { kind: "presence_signal", userId, direction: kind, occurredAt: occurredAt.toISOString() },
        ownerUserId,
      );
      await sync.refreshLocal();
      void synchronizePresenceScan(scanId);
    } finally {
      setBusy(false);
    }
  }

  // The profile owns the visible heading while the transparent native header
  // owns the back action. Android has no `contentInsetAdjustmentBehavior` (an
  // iOS-only prop), so content there has to clear that header itself.
  const contentPaddingTop = embedded
    ? topInset + SCAN_DETAIL_TOP_GAP
    : process.env.EXPO_OS === "ios"
      ? 0
      : insets.top + ANDROID_HEADER_CLEARANCE;
  const contentSideInsets = embedded ? { left: 0, right: 0 } : sideInsets;
  const contentRightBleed = embedded ? sideInsets.right + 48 : 0;

  if (loadState === "loading" && !person) {
    return <PersonProfileShell userId={userId} embedded={embedded} topInset={topInset} />;
  }

  if (loadState === "error" && !person && loadError) {
    return (
      <View
        style={{
          backgroundColor: colors.background,
          flex: 1,
          justifyContent: "center",
          padding: 16,
        }}
      >
        <RequestFeedback error={loadError} onRetry={() => void load()} />
      </View>
    );
  }

  if (loadState === "missing" || !person) {
    return (
      <View
        style={{
          backgroundColor: colors.background,
          flex: 1,
          justifyContent: "center",
        }}
      >
        <EmptyState
          icon="person.2"
          title={t("screenNotFoundTitle")}
          description={t("requestUnavailable")}
        />
      </View>
    );
  }

  const rolePill = personRolePill(person, t);

  // Only one door movement is ever valid, so only that button is shown.
  // Whichever door signal is newest wins: the server timeline (manual edits,
  // other devices) vs the local snapshot/queue (this device, maybe offline).
  const serverAt = serverDoor ? Date.parse(serverDoor.at) : Number.NEGATIVE_INFINITY;
  const localAt = person.lastPresenceAt
    ? Date.parse(person.lastPresenceAt)
    : Number.NEGATIVE_INFINITY;
  const lastDoorKind =
    serverAt >= localAt ? (serverDoor?.kind ?? person.lastPresenceKind) : person.lastPresenceKind;
  const direction: "in" | "out" = lastDoorKind === "in" ? "out" : "in";

  // Once a badge exists, its H22 row lives at the bottom of Personal details
  // instead — this section is then only the unassigned-person action.
  const accreditationSection =
    canAccredit && !person.badgeId ? (
      <View style={{ gap: 12 }}>
        <Text
          accessibilityRole="header"
          style={{
            ...type.footnote,
            color: colors.label,

            fontWeight: "600",
            paddingHorizontal: 16,
          }}
        >
          {t("scannerAccreditation")}
        </Text>
        <BadgeLinkActions
          disabled={busy || badgeInputOpen}
          onNfc={() => beginBadgeAction("nfc")}
          onAlternative={beginBadgeAction}
        />
      </View>
    ) : null;

  // Door logging needs a badge: without one the register is hidden entirely
  // and assigning a badge becomes the profile's primary action instead.
  // The suggested direction (inferred from the last door signal — or
  // overridden when an activity opened a session with no door entry behind
  // it, see PresenceDivergence) is the primary movement action.
  // The secondary button opens the timestamp editor for the other movement.
  const effectiveDirection: "in" | "out" = divergence.primaryOverride ?? direction;
  const otherDirection: "in" | "out" = effectiveDirection === "in" ? "out" : "in";
  // The door-only scan endpoint can't represent either half of the
  // activity-open case (no door session exists for it to open or close) —
  // the valid movement instead creates the signal via createPresenceSignal.
  const isActivityOpenDivergence = divergence.primaryOverride !== null;
  const directionIcon = (dir: "in" | "out") =>
    dir === "in" ? "arrow.right.to.line" : "arrow.left.to.line";
  const directionLabel = (dir: "in" | "out") => (dir === "in" ? t("scannerIn") : t("scannerOut"));
  function openPresenceDraft(kind: "in" | "out", at: string) {
    const params = { id: String(userId), draftKind: kind, draftAt: at };
    if (pathname.includes("/activities/")) {
      router.push({ pathname: "/activities/person/presence/[id]", params });
    } else if (pathname.includes("/others/")) {
      router.push({ pathname: "/others/person/presence/[id]", params });
    } else {
      router.push({ pathname: "/scan/person/presence/[id]", params });
    }
  }

  // The suggested action fires immediately, right on this screen — an
  // activity-open session just can't go through the gated scan endpoint, so
  // it takes the unrestricted one instead, but neither case ever navigates
  // away to confirm a timestamp.
  function registerPrimary() {
    if (isActivityOpenDivergence) {
      void createPresenceSignal(effectiveDirection, new Date());
      return;
    }
    void registerPresence(effectiveDirection);
  }

  // The override direction always opens "Add event" pre-filled instead: it's
  // the less common, more deliberate action, so staff see (and can adjust)
  // the exact timestamp before it's committed, rather than firing blind.
  function registerOther() {
    const at =
      isActivityOpenDivergence && otherDirection === divergence.secondary?.kind
        ? divergence.secondary.at
        : new Date().toISOString();
    openPresenceDraft(otherDirection, at);
  }

  const registerButton = (
    <PressableFeedback
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={
        effectiveDirection === "in" ? t("personRegisterEntry") : t("personRegisterExit")
      }
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={registerPrimary}
      style={{
        alignItems: "center",
        backgroundColor: colors.primaryAction,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flex: 1,
        flexDirection: "row",
        gap: 8,
        height: 50,
        justifyContent: "center",
      }}
    >
      <SymbolView
        name={directionIcon(effectiveDirection)}
        tintColor={colors.primaryActionText}
        size={18}
        weight="semibold"
      />
      <Text
        style={{
          ...type.body,
          color: colors.primaryActionText,

          fontWeight: "600",
        }}
      >
        {directionLabel(effectiveDirection)}
      </Text>
    </PressableFeedback>
  );

  const otherDirectionButton = (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={
        otherDirection === "in" ? t("personRegisterEntry") : t("personRegisterExit")
      }
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={registerOther}
      style={{
        alignItems: "center",
        borderColor: colors.interactiveText,
        borderCurve: "continuous",
        borderRadius: radius.container,
        borderWidth: 1.5,
        flexDirection: "row",
        gap: 7,
        height: 50,
        justifyContent: "center",
        paddingHorizontal: 16,
      }}
    >
      <SymbolView
        name={directionIcon(otherDirection)}
        tintColor={colors.interactiveText}
        size={16}
        weight="semibold"
      />
      <Text style={{ ...type.subhead, color: colors.interactiveText, fontWeight: "600" }}>
        {directionLabel(otherDirection)}
      </Text>
    </PressableFeedback>
  );

  // Same warning row for both divergence cases: a past session that timed
  // out uncredited is offered as a tappable backdated fix; an activity-open
  // session (already handled by the register buttons above, which post
  // straight to the unrestricted signal endpoint for this case) is just the
  // static heads-up, no separate action needed.
  const divergenceWarning = isActivityOpenDivergence ? (
    <View style={{ alignItems: "center", flexDirection: "row", gap: 6 }}>
      <SymbolView
        name="exclamationmark.triangle.fill"
        tintColor={colors.warning}
        size={13}
        accessible={false}
      />
      <Text style={{ ...type.footnote, color: colors.warning, fontWeight: "600" }}>
        {t("presenceActivityOpenIndicator")}
      </Text>
    </View>
  ) : divergence.secondary?.reason === "invalid-window" ? (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="button"
      accessibilityLabel={t("presenceFixStaleSession")}
      onPress={() => openPresenceDraft(divergence.secondary!.kind, divergence.secondary!.at)}
      style={{
        alignItems: "center",
        flexDirection: "row",
        gap: 6,
      }}
    >
      <SymbolView
        name="exclamationmark.triangle.fill"
        tintColor={colors.warning}
        size={13}
        accessible={false}
      />
      <Text style={{ ...type.footnote, color: colors.warning, fontWeight: "600" }}>
        {t("presenceFixStaleSession")}
      </Text>
    </PressableFeedback>
  ) : null;

  const presenceRegisterSection =
    canPresence && person.badgeId ? (
      <Section title={t("personPresenceTitle")}>
        <View style={{ gap: 16, padding: 16 }}>
          <View style={{ alignItems: "center", flexDirection: "row", gap: 10 }}>
            {registerButton}
            {otherDirectionButton}
          </View>
          {divergenceWarning}
        </View>
        <Separator />
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={t("presenceGuaranteedHours")}
          onPress={() => {
            const params = { id: String(userId) };
            if (pathname.includes("/activities/")) {
              router.push({ pathname: "/activities/person/presence/[id]", params });
            } else if (pathname.includes("/others/")) {
              router.push({ pathname: "/others/person/presence/[id]", params });
            } else {
              router.push({ pathname: "/scan/person/presence/[id]", params });
            }
          }}
          style={{}}
        >
          <InfoRow
            icon="checkmark.seal.fill"
            label={t("presenceGuaranteedHours")}
            value={timeline ? formatMinutes(guaranteedMinutes, t) : "—"}
            accessoryIcon="chevron.right"
            valueStyle={{ color: colors.success, fontVariant: ["tabular-nums"], fontWeight: "700" }}
          />
        </PressableFeedback>
      </Section>
    ) : null;

  return (
    <>
      <ScannerCodeEntry
        visible={badgeCodeMethod === "manual"}
        submitLabel={person.badgeId ? t("personReplaceBadge") : t("personLinkBadge")}
        onValue={(code) => void saveBadge(code, attendeeRole ?? undefined)}
        onClose={() => setBadgeCodeMethod(null)}
      />
      <QrCameraModal visible={badgeCodeMethod === "qr"} onClose={() => setBadgeCodeMethod(null)}>
        <QrCamera
          onClose={() => setBadgeCodeMethod(null)}
          onValue={(code) => void saveBadge(code.trim(), attendeeRole ?? undefined)}
        />
      </QrCameraModal>
      <NfcReader
        claimBadge
        visible={badgeReaderVisible}
        onValue={(uid, { claimFailed }) =>
          void saveBadge(uid, attendeeRole ?? undefined, claimFailed)
        }
        onClose={() => setBadgeReaderVisible(false)}
      />
      <View
        ref={scrollViewportRef}
        testID="person-operations-backdrop"
        accessibilityElementsHidden={badgeInputOpen}
        importantForAccessibility={badgeInputOpen ? "no-hide-descendants" : "auto"}
        onLayout={(event) => {
          profileWidths.viewport = event.nativeEvent.layout.width;
          setViewportWidth(profileWidths.viewport);
        }}
        style={{ backgroundColor: "transparent", flex: 1 }}
      >
        <SideBleed
          edge={embedded ? "right" : "both"}
          reach={embedded ? "column" : "window"}
          testID="person-operations-side-bleed"
        >
          <View
            testID="person-operations-neutral-backdrop"
            pointerEvents="none"
            style={{ backgroundColor: colors.background, flex: 1 }}
          />
        </SideBleed>
        <ScrollView
          testID="person-operations-scroll"
          alwaysBounceVertical
          ref={scrollRef}
          {...trueTop.scrollProps}
          contentInsetAdjustmentBehavior={embedded ? "never" : "automatic"}
          contentContainerStyle={{
            alignSelf: embedded ? "stretch" : listColumn.alignSelf,
            gap: 22,
            maxWidth: embedded ? undefined : listColumn.maxWidth,
            paddingBottom: Math.max(40, tabBarBottomInset + 16),
            paddingLeft: CONTENT_PADDING + contentSideInsets.left,
            paddingRight:
              CONTENT_PADDING + (embedded ? contentRightBleed : contentSideInsets.right),
            width: listColumn.width,
            paddingTop: contentPaddingTop,
          }}
          onScroll={(event) => {
            const y = event.nativeEvent.contentOffset.y;
            scrollOffsetRef.current = y;
            setScrolled(y > 8);
            onScrollOffset?.(y);
            trueTop.scrollProps.onScroll(event);
            // Before the first drag, offsets are the automatic inset settling: their minimum is the top.
            if (!heroDraggedRef.current) heroTopRef.current = Math.min(heroTopRef.current ?? y, y);
            heroOverscroll.value = Math.min(0, y - (heroTopRef.current ?? 0));
          }}
          onScrollBeginDrag={(event) => {
            // The inset's scroll event may arrive before this handler attaches; capture the top here.
            const y = event.nativeEvent.contentOffset.y;
            heroTopRef.current = Math.min(heroTopRef.current ?? y, y);
            heroDraggedRef.current = true;
            trueTop.scrollProps.onScrollBeginDrag?.();
          }}
          style={{
            backgroundColor: "transparent",
            flex: 1,
            marginRight: embedded ? -contentRightBleed : undefined,
          }}
        >
          {embedded ? (
            <View
              pointerEvents="none"
              style={{
                height: 0,
                left: -CONTENT_PADDING,
                position: "absolute",
                right: -(CONTENT_PADDING + contentRightBleed),
                top: 0,
              }}
            >
              <ImageHero
                uri={person?.photoUrl ?? seed?.photoUrl}
                dark={dark}
                fallback={noPhotoTint}
                overscroll={heroOverscroll}
                transition={0}
                testID="person-operations-pane-hero"
              />
            </View>
          ) : null}
          {loadState === "error" && loadError ? (
            <RequestFeedback error={loadError} onRetry={() => void load()} />
          ) : null}

          <View
            onLayout={(event) => {
              profileWidths.header = event.nativeEvent.layout.width;
              setHeaderWidth(profileWidths.header);
            }}
            style={{ gap: 2, zIndex: 1 }}
          >
            {/* Staff match the photo to the person in front of them (#934); the
                header is the person profile's: blurred photo hero, centered avatar.
                The hero bleeds past the content column to the viewport edges. */}
            {!embedded ? (
              <View
                pointerEvents="none"
                style={{
                  height: 0,
                  ...profileHeroMargins(
                    viewportWidth,
                    headerWidth,
                    CONTENT_PADDING,
                    false,
                    sideInsets,
                  ),
                }}
              >
                <ImageHero
                  uri={person.photoUrl}
                  dark={dark}
                  fallback={noPhotoTint}
                  overscroll={heroOverscroll}
                  transition={0}
                  testID="person-hero"
                />
              </View>
            ) : null}
            <View style={{ alignItems: "center", gap: 14 }}>
              <PersonAvatar
                testID="person-avatar"
                userId={person.userId}
                name={fullName}
                uri={person.photoUrl ?? null}
                size={avatarSize}
              />
              <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 8 }}>
                <Text
                  selectable
                  accessibilityRole="header"
                  numberOfLines={accessibilityText ? undefined : 2}
                  style={{
                    ...type.title,
                    color: nameColor ?? colors.label,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  {fullName}
                </Text>
                {person.email ? (
                  <Text
                    selectable
                    numberOfLines={1}
                    style={{
                      ...type.callout,
                      color: nameColor ?? colors.label,
                      textAlign: "center",
                    }}
                  >
                    {person.email}
                  </Text>
                ) : null}
              </View>
            </View>
            {rolePill && (sideRegion.edge || embedded) ? (
              // The overlay below would cover the name beside a side column.
              <View style={{ alignSelf: "center", marginTop: 6 }}>
                <RolePill {...rolePill} />
              </View>
            ) : null}
          </View>

          <InkContext.Provider
            value={{ ...PAGE_INK, card: colors.glassCard, secondaryLabel: colors.label }}
          >
            <Section title={t("personPersonalData")}>
              <InfoRow
                label={t("personDni")}
                value={person.dni ?? "—"}
                loading={detailsPending && person.dni == null}
                icon="person.text.rectangle"
              />
              <Separator />
              <InfoRow
                label={t("personShirt")}
                value={person.shirtSize ?? "—"}
                loading={detailsPending && person.shirtSize == null}
                icon="tshirt"
              />

              {canAccredit && person.badgeId ? (
                <>
                  <Separator />
                  <View
                    style={{
                      borderBottomLeftRadius: radius.container,
                      borderBottomRightRadius: radius.container,
                      borderCurve: "continuous",
                      overflow: "hidden",
                    }}
                  >
                    <Swipeable
                      renderRightActions={() => (
                        <AccreditationRevealActions
                          onReplace={confirmReplaceBadge}
                          onDelete={confirmRemoveBadge}
                        />
                      )}
                      rightThreshold={40}
                      overshootRight={false}
                    >
                      <View style={{ backgroundColor: colors.surface }}>
                        <InfoRow
                          label={t("personCurrentBadge")}
                          value={person.badgeId}
                          icon="key.card"
                        />
                      </View>
                    </Swipeable>
                  </View>
                </>
              ) : null}
            </Section>

            {person.intolerances.length > 0 || person.foodIntoleranceNotes ? (
              <Section title={t("personDietaryTitle")}>
                {person.intolerances.length > 0 ? (
                  <InfoRow
                    label={t("personFoodRestrictions")}
                    value={person.intolerances
                      .map((item) => item.label[language] ?? item.label.en ?? String(item.id))
                      .join(", ")}
                    icon="exclamationmark.triangle.fill"
                    valueStyle={{ color: colors.warning, fontWeight: "600" }}
                  />
                ) : null}
                {person.intolerances.length > 0 ? <Separator /> : null}
                <InfoRow
                  label={t("personFoodNotes")}
                  value={person.foodIntoleranceNotes || "—"}
                  icon="note.text"
                />
              </Section>
            ) : null}

            {person.notes ? (
              <Section>
                <InfoRow label={t("personNotes")} value={person.notes} icon="note.text" />
              </Section>
            ) : null}

            {/* Personal details always lead. A history deep-link expands the full
            editable timeline on this same profile and highlights the exact
            record; the normal profile keeps the compact register. */}
            {focusSignal ? (
              <PresenceManagement
                accredited={Boolean(person.badgeId)}
                badgeId={person.badgeId}
                focusSignal={focusSignal}
                onDoorState={onDoorState}
                onFocusedSignalLayout={scrollToFocusedSignal}
                refreshKey={sync.lastSync ?? undefined}
                userId={userId}
              />
            ) : person.badgeId ? (
              presenceRegisterSection
            ) : null}
            {accreditationSection}
          </InkContext.Provider>
        </ScrollView>
      </View>

      {embedded && scrolled && person ? (
        <SideBleed edge="right" testID="person-operations-header-bleed">
          <TopEdgeBlur
            dark={dark}
            height={topInset}
            backdrop={<View style={{ backgroundColor: colors.background, flex: 1 }} />}
          />
        </SideBleed>
      ) : null}

      {rolePill && !sideRegion.edge && !embedded ? (
        <View
          pointerEvents="none"
          style={{
            alignItems: "center",
            height: 44,
            justifyContent: "center",
            position: "absolute",
            right: 16,
            top: insets.top + 6,
          }}
        >
          <RolePill {...rolePill} />
        </View>
      ) : null}
      <BadgeReplacementDialog
        visible={badgeReplacementVisible}
        onClose={() => setBadgeReplacementVisible(false)}
        onSelect={(method) => {
          setBadgeReplacementVisible(false);
          beginBadgeAction(method);
        }}
      />
    </>
  );
}
