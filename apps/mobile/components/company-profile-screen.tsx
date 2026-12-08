import { Image } from "expo-image";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import Stack from "expo-router/stack";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityLinkSection } from "@/components/activity-link-rows";
import { ImageBackdrop, ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { AppRefreshControl } from "@/components/app-refresh-control";
import { ChallengeRow } from "@/components/challenge-rows";
import { Desaturate } from "@/components/company-album";
import { FavouriteStar } from "@/components/favourite-star";
import { FloatingBackButton } from "@/components/floating-back-button";
import { FloatingTitle } from "@/components/floating-title";
import { GlassView, isRealLiquidGlassAvailable } from "@/components/glass-view";
import { EmptyState } from "@/components/native-ui";
import { PageSection } from "@/components/page-section";
import { useApiImage, useFallbackFade } from "@/components/person-avatar";
import { PressableFeedback } from "@/components/pressable-feedback";
import { QuietAction } from "@/components/profile-facts";
import { ProfileRows } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SideBleed } from "@/components/side-bleed";
import {
  RevealView,
  SkeletonGroup,
  SkeletonProfileHeader,
  SkeletonSection,
} from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { type CompanyProfile, companyDescription, fetchCompanyProfile } from "@/lib/company";
import type { SponsorCollection, SponsorCollectionEntry } from "@/lib/diary-sponsors";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useImageBleed } from "@/lib/image-tint";
import { safeBack } from "@/lib/navigation";
import { isTransientError } from "@/lib/offline-error";
import { type CompanySeed, companySeed, seedCompanies, seedPeople } from "@/lib/profile-seed";
import { resolveScheduleText } from "@/lib/schedule";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, MIN_TARGET, motion, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const LOGO = 96;
const TITLE_AT = 150;
const DESCRIPTION_LINES = 4;

type State =
  | { status: "loading" }
  | { status: "ready"; profile: CompanyProfile }
  | { status: "missing" }
  | { status: "error"; error: Error };

/** The company's logo on its own tile (also the stand-scan celebration's centrepiece). */
export function Logo({
  profile,
  dark,
  muted,
  size = LOGO,
}: {
  profile: { logoUrl: string | null; logoNegativeUrl?: string | null };
  dark: boolean;
  muted: boolean;
  size?: number;
}) {
  // The negative artwork is drawn for dark grounds.
  const shown = dark && profile.logoNegativeUrl ? profile.logoNegativeUrl : profile.logoUrl;
  const photo = useApiImage(shown);
  const fallbackFade = useFallbackFade(photo.loaded);
  // Artwork without its own margin is drawn smaller so it never touches the tile (H44).
  const inset = useImageBleed(shown) ? 0.84 : 1;
  const ground = dark && profile.logoNegativeUrl ? colors.elevatedSurface : colors.accentText;
  return (
    <View
      style={{
        backgroundColor: ground,
        borderCurve: "continuous",
        borderRadius: radius.sheet,
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.25)",
        height: size,
        overflow: "hidden",
        width: size,
      }}
    >
      {/* Its own blend group with the card's ground, so Desaturate drains the logo, not the page. */}
      <View
        style={{
          alignItems: "center",
          backgroundColor: ground,
          flex: 1,
          isolation: "isolate",
          justifyContent: "center",
        }}
      >
        {/* Under the logo, fading out as the logo dissolves in (H44). */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center" },
            fallbackFade,
          ]}
        >
          <SymbolView
            name="building.2"
            size={52}
            tintColor={colors.tertiaryLabel}
            accessible={false}
          />
        </Animated.View>
        {photo.props ? (
          <Image
            {...photo.props}
            accessible={false}
            contentFit="contain"
            style={{
              height: (size - 28) * inset,
              opacity: muted ? 0.5 : 1,
              width: (size - 28) * inset,
            }}
          />
        ) : null}
        {muted ? <Desaturate /> : null}
      </View>
    </View>
  );
}

/**
 * The star's glass circle in the bar, easing in and out with the name. The glass materializes
 * through its own effect: fading an ancestor of it breaks the material.
 */
function BarStar({
  shown,
  starred,
  busy,
  label,
  onPress,
}: {
  shown: boolean;
  starred: boolean;
  busy: boolean;
  label: string;
  onPress: () => void;
}) {
  const insets = useSafeAreaInsets();
  const glass = isRealLiquidGlassAvailable();
  const fade = useAnimatedStyle(
    () => ({ opacity: withTiming(shown ? 1 : 0, { duration: motion.duration.slow }) }),
    [shown],
  );
  return (
    <Animated.View
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      pointerEvents={shown ? "box-none" : "none"}
      style={[
        { position: "absolute", right: space.lg, top: insets.top, zIndex: 10 },
        glass ? null : fade,
      ]}
    >
      <GlassView
        colorScheme="auto"
        glassEffectStyle={{
          style: shown ? "regular" : "none",
          animate: true,
          animationDuration: motion.duration.slow / 1000,
        }}
        isInteractive
        style={{ borderRadius: radius.full, height: MIN_TARGET, width: MIN_TARGET }}
      >
        <Animated.View style={glass ? fade : null}>
          <PressableFeedback
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy, selected: starred }}
            disabled={busy}
            feedback="opacity"
            onPress={onPress}
            style={{
              alignItems: "center",
              height: MIN_TARGET,
              justifyContent: "center",
              width: MIN_TARGET,
            }}
          >
            <FavouriteStar on={starred} size={20} />
          </PressableFeedback>
        </Animated.View>
      </GlassView>
    </Animated.View>
  );
}

/** A round control beside the logo. */
function RoundAction({
  role = "button",
  label,
  selected,
  busy,
  onPress,
  children,
}: {
  role?: "button" | "link";
  label: string;
  selected?: boolean;
  busy: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <PressableFeedback
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy, selected }}
      disabled={busy}
      feedback="opacity"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: colors.surface,
        borderRadius: radius.full,
        height: MIN_TARGET,
        justifyContent: "center",
        width: MIN_TARGET,
      }}
    >
      {busy ? <AppActivityIndicator color={colors.accent} /> : children}
    </PressableFeedback>
  );
}

/**
 * A company (H44): logo over a tinted hero, then description, representatives,
 * challenges (only those already public, H45) and activities (H59). Sections
 * with no content are omitted.
 */
export function CompanyProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = Number(id);
  const router = useRouter();
  const { t, language } = useLocale();
  const insets = useSafeAreaInsets();
  const readable = useParticipantLayout("detail");
  const side = useSideInsets();
  const dark = useColorScheme() === "dark";
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const [titleShown, setTitleShown] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // Scroll distance at which the large name has gone under the bar; the bar's blur and title wait for it.
  const [titleAt, setTitleAt] = useState(TITLE_AT);
  const request = useRef(0);
  // iOS keeps the native back circle; a cold deep link has nothing to pop (H59).
  // The zoom transition's canceled swipe-to-dismiss leaves the native back
  // button hidden, so these screens always draw their own glass circle.
  const floatingBack = process.env.EXPO_OS === "android" || !router.canGoBack();

  // What the list that opened this page already knew (memory only, #935): the
  // logo and name draw from it on the first frame while the rest loads.
  const seed = useMemo(() => companySeed(companyId), [companyId]);

  const load = useCallback(async (): Promise<boolean> => {
    const current = ++request.current;
    if (!Number.isSafeInteger(companyId) || companyId <= 0) {
      setState({ status: "missing" });
      return true;
    }
    try {
      const profile = await fetchCompanyProfile(companyId);
      if (current === request.current) setState({ status: "ready", profile });
      return true;
    } catch (cause) {
      if (current !== request.current) return true;
      if (cause instanceof ApiError && (cause.status === 404 || cause.status === 403)) {
        setState({ status: "missing" });
        return true;
      }
      const error = cause instanceof Error ? cause : new Error(String(cause));
      setState((existing) => (existing.status === "ready" ? existing : { status: "error", error }));
      return false;
    }
  }, [companyId]);

  // The reader's own diary entry for this company (#935), when they scanned its stand: favorite,
  // and removal live here now that the Contacts album opens this page.
  const [entry, setEntry] = useState<SponsorCollectionEntry | null>(null);
  // A company in the reader's album with no scan yet: shown grayed out, with no diary controls.
  const [uncollected, setUncollected] = useState(false);
  const [entryBusy, setEntryBusy] = useState(false);
  useEffect(() => {
    let live = true;
    apiFetch<SponsorCollection>("/api/me/diary/sponsors")
      .then((collection) => {
        if (!live) return;
        const item = collection.items.find((candidate) => candidate.enterpriseId === companyId);
        setEntry(item?.entry ?? null);
        setUncollected(item !== undefined && item.entry === null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [companyId]);

  async function changeEntry(action: () => Promise<void>) {
    if (entryBusy) return;
    setEntryBusy(true);
    try {
      await action();
    } catch {
      void haptic("error");
      alert(t("tabDiary"), t("diaryActionError"));
    } finally {
      setEntryBusy(false);
    }
  }

  function patchEntry(patch: { starred: boolean }) {
    if (!entry) return;
    void changeEntry(async () => {
      const next = await apiFetch<SponsorCollectionEntry>(`/api/me/diary/${entry.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      setEntry({ ...entry, starred: next.starred });
      void haptic("selection");
    });
  }

  function removeEntry() {
    if (!entry) return;
    alert(t("diaryRemoveTitle"), undefined, [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("remove"),
        style: "destructive",
        onPress: () =>
          void changeEntry(async () => {
            await apiFetch(`/api/me/diary/${entry.id}`, { method: "DELETE" });
            setEntry(null);
          }),
      },
    ]);
  }

  useEffect(() => {
    setState({ status: "loading" });
    void load();
  }, [load]);

  const profile = state.status === "ready" ? state.profile : null;
  // The header: the loaded profile, else the list's seed while it loads or failed.
  const header: CompanySeed | null =
    profile ?? (seed && (state.status === "loading" || state.status === "error") ? seed : null);
  const name = header?.name ?? "";
  // Reopening this company, or a representative, starts from what is known now.
  useEffect(() => {
    if (!profile) return;
    seedCompanies([
      {
        id: profile.id,
        name: profile.name,
        logoUrl: profile.logoUrl,
        logoNegativeUrl: profile.logoNegativeUrl,
      },
    ]);
    seedPeople(
      profile.representatives.map((person) => ({
        userId: person.userId,
        displayName: person.name,
        photoUrl: person.avatarUrl,
      })),
    );
  }, [profile]);
  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const offset = event.nativeEvent.contentOffset.y;
    setScrolled(offset > 8);
    setTitleShown(offset > titleAt);
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  // An uncollected company keeps the neutral gray hero instead of its logo color.
  // The color is computed on the device (prefetched from the lists); until it
  // is ready the neutral hero shows, then the tint fades in over it.
  // H44: a collected company's logo colors the header (`ImageHero`); an uncollected one keeps
  // the neutral gray hero.
  const heroLogo =
    header && !uncollected
      ? dark && header.logoNegativeUrl
        ? header.logoNegativeUrl
        : header.logoUrl
      : null;
  const nameColor = useImageHeroForeground(heroLogo, dark);
  const site = profile?.website;
  const description = profile ? companyDescription(profile, language) : null;
  const descriptionStyle = {
    color: colors.label,
    fontSize: type.callout.fontSize,
    lineHeight: 23,
  } as const;
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      {floatingBack ? <FloatingBackButton onPress={() => safeBack(router, "/")} /> : null}
      {floatingBack ? <Stack.Screen options={{ headerShown: false }} /> : null}
      {header ? (
        <SideBleed reach="window">
          <ImageBackdrop uri={heroLogo} dark={dark} />
        </SideBleed>
      ) : null}
      <Animated.ScrollView
        testID="company-profile"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
        contentContainerStyle={{
          flexGrow: 1,
          gap: 24,
          // On the content, not the scroll view: the hero is absolute and so spans the full width,
          // under the side column, while the rows stay clear of it.
          paddingBottom: Math.max(40, insets.bottom + 24),
          paddingLeft: side.left,
          paddingRight: side.right,
          paddingTop: insets.top + 56,
        }}
      >
        {header ? <ImageHero uri={heroLogo} dark={dark} testID="company-hero" /> : null}
        {state.status === "missing" ? (
          <EmptyState icon="building.2" title={t("companyNotFound")} />
        ) : !header ? (
          state.status === "error" ? (
            <RequestFeedback
              error={state.error}
              onRetry={isTransientError(state.error) ? () => load() : undefined}
            />
          ) : (
            // Opened without a list behind it (a deep link): the page's shape, not a spinner.
            <SkeletonGroup testID="company-profile-skeleton">
              <SkeletonProfileHeader size={LOGO} shape="tile" />
              <View style={{ gap: 24, ...readable.content }}>
                <SkeletonSection rows={3} />
                <SkeletonSection title rows={2} />
              </View>
            </SkeletonGroup>
          )
        ) : (
          <>
            <View style={{ gap: space.md, ...readable.content }}>
              <View
                style={{
                  alignItems: "flex-end",
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <Link.AppleZoomTarget>
                  <Logo profile={header} dark={dark} muted={uncollected} size={LOGO} />
                </Link.AppleZoomTarget>
                <View style={{ flexDirection: "row", gap: space.sm }}>
                  {entry ? (
                    <RoundAction
                      label={t(entry.starred ? "diaryUnfavourite" : "diaryFavourite")}
                      selected={entry.starred}
                      busy={entryBusy}
                      onPress={() => patchEntry({ starred: !entry.starred })}
                    >
                      <FavouriteStar on={entry.starred} size={20} />
                    </RoundAction>
                  ) : null}
                  {site ? (
                    <RoundAction
                      role="link"
                      label={site.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                      busy={false}
                      onPress={() => void Linking.openURL(site)}
                    >
                      <SymbolView
                        accessible={false}
                        name="globe"
                        size={20}
                        tintColor={colors.label}
                      />
                    </RoundAction>
                  ) : null}
                </View>
              </View>
              <View
                onLayout={({ nativeEvent: { layout } }) =>
                  // Content sits 56 pt below the top inset, the bar 44 pt: the name is under the bar
                  // once its bottom edge (after the logo and gap) is 12 pt up.
                  setTitleAt(layout.y + layout.height + 12)
                }
                style={{ gap: space.xs }}
              >
                <Text
                  accessibilityRole="header"
                  selectable
                  style={{
                    color: nameColor ?? colors.label,
                    fontSize: type.title.fontSize,
                    fontWeight: "700",
                  }}
                >
                  {header.name}
                </Text>
                {uncollected || entry ? (
                  <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                    <SymbolView
                      accessible={false}
                      name={entry ? "checkmark.circle.fill" : "qrcode.viewfinder"}
                      size={16}
                      tintColor={entry ? colors.success : (nameColor ?? colors.secondaryLabel)}
                    />
                    <Text
                      style={{
                        ...type.subhead,
                        color: nameColor ?? colors.secondaryLabel,
                        flexShrink: 1,
                      }}
                    >
                      {entry
                        ? t("diaryCompanyCollectedOn", {
                            date: new Date(entry.createdAt).toLocaleDateString(language, {
                              day: "numeric",
                              month: "long",
                            }),
                          })
                        : t("diaryCompanyVisitBooth")}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {profile ? null : state.status === "error" ? (
              <View style={readable.content}>
                {/* Keep the header the list gave us; only the rest failed. */}
                <RequestFeedback
                  error={state.error}
                  message={t("profileRestError")}
                  onRetry={isTransientError(state.error) ? () => load() : undefined}
                />
              </View>
            ) : (
              <SkeletonGroup testID="company-profile-skeleton">
                <View style={{ gap: 24, ...readable.content }}>
                  <SkeletonSection rows={3} />
                  <SkeletonSection title rows={2} />
                </View>
              </SkeletonGroup>
            )}

            {profile ? (
              <RevealView>
                <View style={{ gap: 24, ...readable.content }}>
                  {description ? (
                    <View style={{ gap: 6 }}>
                      <Text
                        selectable
                        numberOfLines={expanded ? undefined : DESCRIPTION_LINES}
                        style={descriptionStyle}
                      >
                        {description}
                      </Text>
                      {/* iOS reports only the clamped lines, so measure an unclamped copy. */}
                      <Text
                        accessible={false}
                        importantForAccessibility="no-hide-descendants"
                        pointerEvents="none"
                        onTextLayout={(event) =>
                          setClamped(event.nativeEvent.lines.length > DESCRIPTION_LINES)
                        }
                        style={[
                          descriptionStyle,
                          { opacity: 0, position: "absolute", left: 0, right: 0 },
                        ]}
                      >
                        {description}
                      </Text>
                      {clamped && !expanded ? (
                        <PressableFeedback
                          feedback="opacity"
                          accessibilityRole="button"
                          onPress={() => setExpanded(true)}
                          style={{
                            alignSelf: "flex-end",
                            minHeight: 44,
                            justifyContent: "center",
                            paddingHorizontal: 8,
                          }}
                        >
                          <Text
                            style={{
                              color: colors.accent,
                              fontSize: type.callout.fontSize,
                              fontWeight: "600",
                            }}
                          >
                            {t("companyMore")}
                          </Text>
                        </PressableFeedback>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                {profile.representatives.length > 0 ? (
                  <View style={readable.content}>
                    <PageSection title={t("companyRepresentatives")}>
                      <ProfileRows
                        items={profile.representatives.map((person) => ({
                          key: String(person.userId),
                          userId: person.userId,
                          name: person.name,
                          firstName: person.firstName,
                          surname: person.surname,
                          uri: person.avatarUrl,
                          href: `/people/${person.userId}`,
                        }))}
                      />
                    </PageSection>
                  </View>
                ) : null}

                <View style={{ gap: 24, ...readable.content }}>
                  {profile.challenges.length > 0 ? (
                    <PageSection
                      title={t(
                        profile.challenges.length === 1 ? "companyChallenge" : "companyChallenges",
                      )}
                    >
                      {profile.challenges.map((challenge) => (
                        <ChallengeRow
                          key={challenge.id}
                          name={challenge.title}
                          subtitle={challenge.summary}
                          company={profile}
                          onPress={() =>
                            router.push({
                              pathname: "/projects/challenge",
                              params: { challengeId: String(challenge.id) },
                            })
                          }
                        />
                      ))}
                    </PageSection>
                  ) : null}

                  <ActivityLinkSection
                    title={t(
                      profile.activities.length === 1 ? "companyActivity" : "companyActivities",
                    )}
                    items={profile.activities.map((item) => ({
                      id: item.id,
                      title: resolveScheduleText(item, language).title,
                      startsAt: item.startsAt,
                      endsAt: item.endsAt,
                      location: item.location,
                    }))}
                  />

                  {entry ? (
                    <QuietAction
                      label={t("diaryCompanyRemove")}
                      disabled={entryBusy}
                      onPress={removeEntry}
                    />
                  ) : null}
                </View>
              </RevealView>
            ) : null}
          </>
        )}
      </Animated.ScrollView>
      {scrolled && header ? (
        <FloatingTitle
          title={titleShown ? name : null}
          end={entry ? 72 : 16}
          backdrop={<ImageBackdrop uri={heroLogo} dark={dark} />}
        />
      ) : null}
      {scrolled && entry ? (
        <BarStar
          shown={titleShown}
          starred={entry.starred}
          busy={entryBusy}
          label={t(entry.starred ? "diaryUnfavourite" : "diaryFavourite")}
          onPress={() => patchEntry({ starred: !entry.starred })}
        />
      ) : null}
    </View>
  );
}
