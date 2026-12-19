import { shouldShowEditionSelector } from "@hackos/shared/editions";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
  useScrollToTop,
} from "expo-router";
import { type ComponentProps, useCallback, useEffect, useRef, useState } from "react";
import {
  type ColorValue,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountWalletButton, useAccountWallet, WalletReveal } from "@/components/account-wallet";
import { type MenuAction, type MenuComponentRef, MenuView } from "@/components/app-menu";
import { EditionClosedNotice } from "@/components/edition-closed-notice";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import {
  ActionButton,
  InfoRow,
  ROW_ICON_INSET,
  RowIcon,
  Section,
  Separator,
} from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { ProfilePage, useProfilePage } from "@/components/profile-page";
import { ProfilePhotoMenu } from "@/components/profile-photo-menu";
import { RequestFeedback } from "@/components/RequestFeedback";
import { rolePillWidth } from "@/components/role-pill";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { SymbolView } from "@/components/symbol";
import { VersionText } from "@/components/version-text";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import { appVersionLabel } from "@/lib/app-version";
import { forceLocalSignOut, signOut } from "@/lib/auth-client";
import { viewedEditionSummary } from "@/lib/edition";
import { haptic } from "@/lib/haptics";
import { type Lang, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { NETWORKING_PROFILE_PATH } from "@/lib/networking-profile";
import { PROFILE_TASKS_PATH } from "@/lib/profile-tasks";
import { roleDisplayName } from "@/lib/role-filters";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { useRsvps } from "@/lib/rsvps";
import { wipeAttendanceRoster } from "@/lib/scanner-db";
import { useSideRegion } from "@/lib/side-region";
import { canManageStands, canViewStaffStatistics, isPadIdiom } from "@/lib/tabs";
import { useApiModeSwitcher } from "@/lib/use-api-mode-switcher";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
import { useBarTop } from "@/lib/vertical-bar-edge";
import {
  ACCOUNT_WALLET_BUTTON_GAP,
  ACCOUNT_WALLET_BUTTON_INSET,
  ACCOUNT_WALLET_BUTTON_SIZE,
  accountAvatarDrop,
} from "@/lib/wallet-reveal";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const LANGUAGES: Lang[] = ["en", "es", "gl"];
/** H51: wait for the sheet dismissal + push transition before the visible scroll. */
const TRANSITION_SETTLE_MS = 450;
/** H51: time the animated scroll takes before the Preferences row flashes. */
const SCROLL_SETTLE_MS = 450;

/** Account overview with the same participant-owned profile fields exposed on web. */
export default function AccountScreen() {
  useColorScheme();
  const router = useRouter();
  const { t, language } = useLocale();
  const readable = useParticipantLayout("list");
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const avatarSize = isPadIdiom() ? 144 : 100;
  const wallet = useAccountWallet(t("ticketLabel"));
  const navigation = useNavigation();
  const side = useSideRegion();
  const nativeHeader = isRealLiquidGlassAvailable() && (Boolean(side.edge) || isPadIdiom());
  useEffect(() => {
    navigation.setOptions({
      title: "",
      headerTitle: "",
      headerShown: nativeHeader,
      headerBackVisible: false,
      headerLargeTitle: false,
      headerShadowVisible: false,
      headerTransparent: true,
      headerStyle: { backgroundColor: "transparent" },
      // The profile page draws its bar's soft edge under its own titles.
      scrollEdgeEffects: { top: "hidden" },
    });
  }, [navigation, nativeHeader]);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const ticketWidth = rolePillWidth(t("ticketLabel"), fontScale);
  // Native toolbar items cannot be measured: a hidden copy of the bar's title gives its width.
  const [barTitleWidth, setBarTitleWidth] = useState(0);
  const barTitleStyle = {
    color: colors.label,
    fontSize: type.title.fontSize,
    fontWeight: "700",
  } as const;
  // H28, H55: the avatar starts below whatever shares the bar's row with it, the ticket capsule
  // or, in the native bar, the leading title (a folded Duo's band is too narrow for both).
  const ticketDrop = accountAvatarDrop({
    contentWidth: windowWidth - side.size,
    avatarSize,
    buttonWidth: nativeHeader ? barTitleWidth : ticketWidth,
  });
  const safeArea = useSafeAreaInsets();
  const barTop = useBarTop();
  // The pull that opens the photo is also the page's refresh.
  const page = useProfilePage({
    avatarSize,
    drop: ticketDrop,
    barCentreY: barTop + ACCOUNT_WALLET_BUTTON_GAP + ACCOUNT_WALLET_BUTTON_SIZE / 2,
    onExpand: () => void refreshAccount(),
  });
  useScrollToTop(page.scrollToTopRef);
  const { me, loading, error, offline, staleSince, refetch } = useMeContext();
  const revealDeveloperMode = useApiModeSwitcher();
  const {
    intolerances,
    reload: loadSupportingData,
    error: intolerancesError,
  } = useFoodIntolerances(Boolean(me));
  const rsvps = useRsvps(me?.hasEventAccess ? me.id : null);
  const loadRsvps = rsvps.load;
  useFocusEffect(
    useCallback(() => {
      void loadRsvps();
    }, [loadRsvps]),
  );
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [languageError, setLanguageError] = useState<Error | null>(null);
  const [languageRetry, setLanguageRetry] = useState<Lang | null>(null);
  const [refreshingAccount, setRefreshingAccount] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<Error | null>(null);
  const highlight = useNotificationsHighlight(
    page.scrollTo,
    page.viewportHeight,
    page.layout.contentTop,
  );

  function returnToSignIn() {
    forceLocalSignOut();
    router.replace("/(auth)/sign-in");
  }

  async function refreshAccount() {
    if (refreshingAccount) return;
    setRefreshingAccount(true);
    try {
      await Promise.all([refetch(), loadSupportingData(), loadRsvps()]);
    } finally {
      setRefreshingAccount(false);
    }
  }

  async function changeLanguage(nextLanguage: Lang) {
    if (nextLanguage === me?.language || savingLanguage) return;
    setSavingLanguage(true);
    setLanguageError(null);
    setLanguageRetry(nextLanguage);
    try {
      await apiFetch("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: nextLanguage }),
      });
      await refetch();
      setLanguageRetry(null);
      void haptic("selection");
    } catch (cause) {
      setLanguageError(cause instanceof Error ? cause : new Error(t("accountLanguageError")));
    } finally {
      setSavingLanguage(false);
    }
  }

  async function endSession() {
    if (!me || signingOut) return;
    const ownerUserId = me.id;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const { error: authError } = await signOut();
      if (authError) throw new Error(authError.message || t("signOutError"));
    } catch (cause) {
      setSignOutError(cause instanceof Error ? cause : new Error(t("signOutError")));
      setSigningOut(false);
      return;
    }
    // The roster is shared event data, while the offline scan queue is
    // user-owned and intentionally remains available after a re-login.
    try {
      await wipeAttendanceRoster(ownerUserId);
    } catch {
      // Best effort: a failed local roster wipe must not resurface after the
      // on-device session is already gone.
    }
  }

  function confirmSignOut() {
    // Staff still able to scan offline (using a cached profile) could lock
    // themselves out entirely by signing out with no server reachable to
    // re-authenticate against — warn them before that happens.
    const capabilities = me?.capabilities ?? [];
    const isStaff =
      capabilities.includes("*") ||
      capabilities.some((capability) =>
        ["accredit:scan", "presence:scan", "activity:scan"].includes(capability),
      );
    if (offline && isStaff) {
      alert(t("signOutOfflineConfirmTitle"), t("signOutOfflineConfirmBody"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("signOut"), style: "destructive", onPress: () => void endSession() },
      ]);
      return;
    }
    alert(t("signOutConfirmTitle"), t("signOutConfirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("signOut"), style: "destructive", onPress: () => void endSession() },
    ]);
  }

  if (loading && !me) return <RequestFeedback loading />;
  if (!me) return <RequestFeedback error={error} onRetry={() => void refetch()} />;

  const fullName = [me.name, me.surname].filter(Boolean).join(" ") || me.email;
  const canEditDietary = !offline && !me.dietaryLocked;
  const dietaryLabels = me.foodIntolerances
    .map((id) => intolerances.find((item) => item.id === id)?.label[language] ?? String(id))
    .join(", ");
  const dietaryValue =
    dietaryLabels || (me.dietaryConfirmedAt ? t("noRestrictions") : t("accountNoneDeclared"));

  return (
    <View style={{ flex: 1 }}>
      {nativeHeader ? (
        <>
          {/* The open photo fills the bar's row: the title would sit on the picture (H55). */}
          {page.open ? null : (
            <Stack.Toolbar placement="left">
              <Stack.Toolbar.View hidesSharedBackground>
                <Text accessibilityRole="header" style={barTitleStyle}>
                  {t("tabAccount")}
                </Text>
              </Stack.Toolbar.View>
            </Stack.Toolbar>
          )}
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={({ nativeEvent }) => setBarTitleWidth(nativeEvent.layout.width)}
            style={[barTitleStyle, { opacity: 0, position: "absolute" }]}
          >
            {t("tabAccount")}
          </Text>
        </>
      ) : null}
      <ProfilePage
        testID="account-scroll"
        controller={page}
        image={me.image}
        name={fullName}
        status={[
          roleDisplayName(me.visibleRoleName, t),
          me.badgeId ? t("accountAccredited") : t("accountNotAccredited"),
        ]
          .filter(Boolean)
          .join(", ")}
        userId={me.id}
        persist
        titleRoom={{
          // The docked name stops short of the native bar's leading title (H55).
          left: nativeHeader ? 16 + barTitleWidth + 8 : 0,
          // Beside a side column the native ticket item stands in it, outside the band.
          right: side.edge
            ? 0
            : ACCOUNT_WALLET_BUTTON_INSET + ticketWidth + ACCOUNT_WALLET_BUTTON_GAP,
        }}
        avatarControl={
          <ProfilePhotoMenu
            bare
            userId={me.id}
            testID="account-avatar"
            name={fullName}
            image={me.image}
            size={avatarSize}
            onEnlarge={page.expandable ? () => page.setExpanded(true) : undefined}
          />
        }
        photoEditControl={
          <ProfilePhotoMenu
            userId={me.id}
            name={fullName}
            image={me.image}
            size={44}
            trigger={
              <GlassView
                colorScheme="dark"
                glassEffectStyle="regular"
                isInteractive
                accessible
                accessibilityRole="button"
                accessibilityLabel={t("profilePhotoChange")}
                style={{
                  alignItems: "center",
                  borderRadius: radius.full,
                  height: 44,
                  justifyContent: "center",
                  width: 44,
                }}
              >
                <SymbolView accessible={false} name="pencil" size={18} tintColor={colors.onStage} />
              </GlassView>
            }
          />
        }
      >
        <View
          style={{
            alignSelf: readable.content.alignSelf,
            gap: 20,
            maxWidth: readable.content.maxWidth,
            // The page is no scroll view: on iOS nothing adds the home indicator's inset for it.
            paddingBottom:
              Math.max(32, tabBarBottomInset + 24) + (Platform.OS === "ios" ? safeArea.bottom : 0),
            paddingHorizontal: readable.content.paddingHorizontal,
            width: readable.content.width,
          }}
        >
          {intolerancesError ? (
            <RequestFeedback error={intolerancesError} onRetry={() => void loadSupportingData()} />
          ) : null}
          {languageError ? (
            <RequestFeedback
              error={languageError}
              message={t("accountLanguageError")}
              onRetry={languageRetry ? () => void changeLanguage(languageRetry) : undefined}
            />
          ) : null}
          {offline ? (
            <StaleDataBanner updatedAt={staleSince} />
          ) : error ? (
            <RequestFeedback error={error} onRetry={() => void refetch()} />
          ) : null}

          <EditionClosedNotice />

          <Section title={t("accountProfile")}>
            <InfoRow label={t("accountName")} value={fullName} icon="person" />
            <Separator inset={ROW_ICON_INSET} />
            <LanguageRow
              language={me.language}
              saving={savingLanguage}
              onChange={(next) => void changeLanguage(next)}
            />
            <EditionRow />
          </Section>

          <Section title={t("accountContact")}>
            <InfoRow
              label={t("accountEmail")}
              value={me.email}
              icon="envelope"
              accessoryIcon={
                me.emailVerified ? "checkmark.seal.fill" : "exclamationmark.triangle.fill"
              }
              accessoryColor={me.emailVerified ? colors.success : colors.warning}
              accessoryLabel={me.emailVerified ? t("accountVerified") : t("accountNotVerified")}
            />
          </Section>

          <Section title={t("accountEventDetails")}>
            <InfoRow
              label={t("accountBadge")}
              value={me.badgeId ?? t("accountNoBadge")}
              icon="key.card"
              iconColor={colors.warning}
            />
            <Separator inset={ROW_ICON_INSET} />
            <InfoRow
              label={t("accountShirtSize")}
              value={me.shirtSize || t("accountNotSet")}
              icon="tshirt"
              iconColor={colors.purple}
            />
            <Separator inset={ROW_ICON_INSET} />
            {canEditDietary ? (
              <PressableFeedback
                feedback="opacity"
                accessibilityLabel={t("accountFoodIntolerances")}
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: PROFILE_TASKS_PATH,
                    params: { tasks: "dietary", edit: "1" },
                  })
                }
              >
                <InfoRow
                  label={t("accountFoodIntolerances")}
                  value={dietaryValue}
                  icon="fork.knife"
                  iconColor={colors.success}
                  accessoryIcon="chevron.right"
                />
              </PressableFeedback>
            ) : (
              <InfoRow
                label={t("accountFoodIntolerances")}
                value={dietaryValue}
                icon="fork.knife"
                iconColor={colors.success}
              />
            )}
            {/* #934, #935: always available, not tied to the event window. */}
            <Separator inset={ROW_ICON_INSET} />
            <AccountSubpageRow
              label={t("accountNetworkingProfile")}
              icon="person.crop.circle"
              onPress={() => router.push(NETWORKING_PROFILE_PATH)}
            />
            {me.foodIntoleranceNotes ? (
              <>
                <Separator inset={ROW_ICON_INSET} />
                <View style={{ gap: 5, padding: 16 }}>
                  <Text
                    selectable
                    style={{ color: colors.secondaryLabel, fontSize: type.footnote.fontSize }}
                  >
                    {t("accountDietaryNotes")}
                  </Text>
                  <Text selectable style={{ color: colors.label, fontSize: type.callout.fontSize }}>
                    {me.foodIntoleranceNotes}
                  </Text>
                </View>
              </>
            ) : null}
            {rsvps.items.length > 0 ? (
              <>
                <Separator inset={ROW_ICON_INSET} />
                <AccountSubpageRow
                  label={t("profileRsvpTitle")}
                  icon="calendar.badge.checkmark"
                  iconColor={colors.success}
                  onPress={() => router.push("/others/rsvps")}
                />
              </>
            ) : null}
          </Section>

          {/* H51: every notification setting lives here; the Schedule bell only shows the inbox. */}
          <View testID="account-notifications" onLayout={highlight.onRowLayout}>
            <Section title={t("alertsNotifications")}>
              <View>
                <AccountSubpageRow
                  label={t("notificationsPreferences")}
                  icon="bell"
                  iconColor={colors.destructive}
                  onPress={() => router.push("/others/notification-settings")}
                />
                <Animated.View
                  pointerEvents="none"
                  testID="account-notifications-highlight"
                  style={[
                    {
                      backgroundColor: colors.accent,
                      bottom: 0,
                      left: 0,
                      position: "absolute",
                      right: 0,
                      top: 0,
                    },
                    highlight.style,
                  ]}
                />
              </View>
            </Section>
          </View>

          {canViewStaffStatistics(me.capabilities) || canManageStands(me.capabilities) ? (
            <Section title={t("accountStaff")}>
              {canViewStaffStatistics(me.capabilities) ? (
                <AccountSubpageRow
                  label={t("accountStatistics")}
                  icon="chart.bar.xaxis"
                  iconColor={colors.purple}
                  onPress={() => router.push("/others/statistics")}
                />
              ) : null}
              {canViewStaffStatistics(me.capabilities) && canManageStands(me.capabilities) ? (
                <Separator inset={ROW_ICON_INSET} />
              ) : null}
              {canManageStands(me.capabilities) ? (
                <AccountSubpageRow
                  label={t("accountStands")}
                  icon="wave.3.right"
                  onPress={() => router.push("/others/stands")}
                />
              ) : null}
            </Section>
          ) : null}

          <Section title={t("accountApp")}>
            <AccountSubpageRow
              label={t("storageTitle")}
              icon="internaldrive.fill"
              iconColor={colors.iconTile}
              onPress={() => router.push("/others/storage")}
            />
          </Section>

          <Section title={t("accountAccount")}>
            <AccountSubpageRow
              label={t("accountLegalTitle")}
              icon="doc.text"
              iconColor={colors.iconTile}
              onPress={() => router.push("/others/legal")}
            />
            <Separator inset={ROW_ICON_INSET} />
            <AccountSubpageRow
              label={t("accountDeleteSection")}
              icon="trash"
              iconColor={colors.destructive}
              onPress={() => router.push("/others/delete-account")}
            />
          </Section>

          {signOutError ? (
            <>
              <RequestFeedback
                error={signOutError}
                message={t("signOutError")}
                onRetry={() => void endSession()}
              />
              <PressableFeedback
                feedback="opacity"
                accessibilityLabel={t("backToSignIn")}
                accessibilityRole="link"
                onPress={returnToSignIn}
                style={{ alignItems: "center", justifyContent: "center", minHeight: 44 }}
              >
                <Text
                  selectable
                  style={{
                    color: colors.interactiveText,
                    fontSize: type.subhead.fontSize,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  {t("backToSignIn")}
                </Text>
              </PressableFeedback>
            </>
          ) : null}
          <Section title={t("sessionTitle")} footer={t("sessionActive", { email: me.email })}>
            <ActionButton
              label={t("signOut")}
              icon="rectangle.portrait.and.arrow.right"
              destructive
              busy={signingOut}
              onPress={confirmSignOut}
            />
          </Section>
          <Pressable
            accessibilityLabel={appVersionLabel}
            onPress={revealDeveloperMode}
            style={{ alignSelf: "center", padding: 8 }}
          >
            <VersionText color={colors.secondaryLabel} fontSize={type.caption.fontSize} />
          </Pressable>
        </View>
      </ProfilePage>
      <AccountWalletButton wallet={wallet} />
      <WalletReveal wallet={wallet} />
    </View>
  );
}

/**
 * H51: the alerts gear opens Account with `?highlight=notifications`. The
 * param is consumed once: scroll the Notifications section into view, flash
 * the Preferences row, then clear the param so a re-render or refocus does
 * not replay it.
 */
function useNotificationsHighlight(
  scrollTo: (y: number, animated?: boolean) => void,
  viewportHeight: number,
  /** Where the page's content starts, under the header. */
  contentTop: number,
) {
  const router = useRouter();
  const { highlight, highlightAt } = useLocalSearchParams<{
    highlight?: string;
    highlightAt?: string;
  }>();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  const [rowY, setRowY] = useState<number | null>(null);
  const handled = useRef(false);
  const lastNonce = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ rowY, viewportHeight, reduceMotion });
  latest.current = { rowY, viewportHeight, reduceMotion };
  const requested = highlight === "notifications";

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (!requested) {
      handled.current = false;
      return;
    }
    // A new nonce (another gear tap) re-arms the handler.
    if (handled.current && lastNonce.current !== highlightAt) handled.current = false;
    lastNonce.current = highlightAt;
    // Wait for both layouts; children can report before the scroll view.
    if (handled.current || rowY === null || viewportHeight === 0) return;
    handled.current = true;
    router.setParams({ highlight: undefined, highlightAt: undefined });
    // Always start from the top, then scroll only once the sheet dismissal and
    // navigation transition have finished, so the user sees the page move.
    // Under the automatic inset the true top is negative; y 0 would start
    // with the avatar already part-way into the island.
    if (timer.current) clearTimeout(timer.current);
    opacity.value = 0;
    scrollTo(0, false);
    timer.current = setTimeout(
      () => {
        const { rowY: y, viewportHeight: height, reduceMotion: reduced } = latest.current;
        // Leave the row a third of the way down so the section header shows too.
        scrollTo(contentTop + (y ?? 0) - height / 3, !reduced);
        // Flash after the scroll animation has settled.
        opacity.value = reduced
          ? withSequence(
              withTiming(0.18, { duration: 0 }),
              withDelay(1000, withTiming(0, { duration: 0 })),
            )
          : withSequence(
              withDelay(SCROLL_SETTLE_MS, withTiming(0.18, { duration: 200 })),
              withDelay(400, withTiming(0, { duration: 450 })),
            );
      },
      reduceMotion ? 0 : TRANSITION_SETTLE_MS,
    );
  }, [
    opacity,
    reduceMotion,
    requested,
    highlightAt,
    router,
    rowY,
    scrollTo,
    contentTop,
    viewportHeight,
  ]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return {
    style,
    onRowLayout: ({ nativeEvent }: LayoutChangeEvent) => setRowY(nativeEvent.layout.y),
  };
}

function AccountSubpageRow({
  label,
  icon,
  iconColor,
  onPress,
}: {
  label: string;
  icon: Parameters<typeof InfoRow>[0]["icon"];
  iconColor?: ColorValue;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
    >
      <InfoRow
        accessoryIcon="chevron.right"
        icon={icon}
        iconColor={iconColor}
        label={label}
        value=""
      />
    </PressableFeedback>
  );
}

function LanguageRow({
  language,
  saving,
  onChange,
}: {
  language: string;
  saving: boolean;
  onChange: (language: Lang) => void;
}) {
  const { t } = useLocale();
  return (
    <MenuRow
      label={t("accountLanguage")}
      value={languageName(language)}
      icon="globe"
      saving={saving}
      options={LANGUAGES.map((lang) => ({
        id: lang,
        title: languageName(lang),
        selected: lang === language,
      }))}
      onSelect={(id) => onChange(id as Lang)}
    />
  );
}

/** Edition selector (multi-edition): shown only when there is more than one edition to view. */
function EditionRow() {
  const { t } = useLocale();
  const { editions = [], me, viewedEdition = null, switchEdition } = useMeContext();
  const [switching, setSwitching] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  if (!shouldShowEditionSelector(editions)) return null;
  const selected = viewedEditionSummary(editions, viewedEdition);
  const name = selected?.name ?? me?.edition?.name ?? "";
  return (
    <>
      <Separator inset={ROW_ICON_INSET} />
      <MenuRow
        label={t("accountEdition")}
        value={name}
        icon="calendar"
        saving={switching}
        options={editions.map((edition) => ({
          id: edition.eventKey,
          title: edition.name,
          selected: edition.eventKey === selected?.eventKey,
        }))}
        onSelect={(id) => {
          const target = editions.find((edition) => edition.eventKey === id);
          if (!target || target.eventKey === selected?.eventKey) return;
          setSwitching(true);
          setFailed(null);
          // The current edition is the absence of a selection (no header).
          switchEdition(target.isCurrent ? null : target.eventKey)
            .catch((error: unknown) =>
              setFailed(error instanceof Error ? error : new Error(String(error))),
            )
            .finally(() => setSwitching(false));
        }}
      />
      {failed ? <RequestFeedback error={failed} /> : null}
    </>
  );
}

function MenuRow({
  label,
  value,
  icon,
  saving,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  icon: ComponentProps<typeof InfoRow>["icon"];
  saving: boolean;
  options: { id: string; title: string; selected: boolean }[];
  onSelect: (id: string) => void;
}) {
  const menuRef = useRef<MenuComponentRef>(null);
  const actions = options.map(
    (option): MenuAction => ({
      id: option.id,
      title: option.title,
      state: option.selected ? "on" : "off",
      attributes: saving ? { disabled: true } : undefined,
    }),
  );
  const accessibility = {
    accessible: true,
    accessibilityLabel: label,
    accessibilityRole: "button",
    accessibilityState: { disabled: saving, busy: saving },
  } as const;

  if (Platform.OS !== "android") {
    // Only the value is the menu's trigger, so UIKit anchors the dropdown to the trailing edge.
    return (
      <View
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.md,
          minHeight: 52,
          paddingHorizontal: space.lg,
        }}
      >
        {icon ? <RowIcon name={icon} /> : null}
        <Text style={{ color: colors.label, flex: 1, fontSize: type.body.fontSize }}>{label}</Text>
        <MenuView
          actions={actions}
          onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
        >
          <View
            {...accessibility}
            accessibilityValue={{ text: value }}
            style={{ alignItems: "center", flexDirection: "row", gap: space.sm, minHeight: 44 }}
          >
            <Text style={{ color: colors.secondaryLabel, fontSize: type.callout.fontSize }}>
              {value}
            </Text>
            <SymbolView
              accessible={false}
              name="chevron.up.chevron.down"
              size={14}
              tintColor={colors.secondaryLabel}
            />
          </View>
        </MenuView>
      </View>
    );
  }

  const row = <InfoRow label={label} value={value} icon={icon} accessoryIcon="chevron.down" />;
  // Material's DropdownMenu aligns its popup to the start edge of the anchor, so a
  // full-width trigger opened it at the screen's left edge. Keep the whole row
  // tappable but anchor the menu to a 1dp strip at the row's trailing edge.
  return (
    <View>
      <Pressable {...accessibility} onPress={() => menuRef.current?.show()}>
        {row}
      </Pressable>
      <MenuView
        ref={menuRef}
        actions={actions}
        onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
        style={{ position: "absolute", top: 0, bottom: 0, right: 16, width: 1 }}
      >
        <View style={{ width: 1, height: 1 }} />
      </MenuView>
    </View>
  );
}

function languageName(language: string) {
  return (
    ({ en: "English", es: "Español", gl: "Galego" } as Record<string, string>)[language] ?? language
  );
}
