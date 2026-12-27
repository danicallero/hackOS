import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { ActivityLinkSection } from "@/components/activity-link-rows";
import { ImageBackdrop, ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { usePageBarInset } from "@/components/bar-column";
import { ChallengeRow } from "@/components/challenge-rows";
import { Logo } from "@/components/company-logo";
import {
  DETAIL_ART,
  DetailBar,
  DetailHeading,
  DetailPage,
  DetailSkeleton,
} from "@/components/detail-page";
import { ExpandableText } from "@/components/expandable-text";
import { FavouriteStar } from "@/components/favourite-star";
import { GlassBackdrop } from "@/components/glass-backdrop";
import { GlassCircle } from "@/components/glass-icon-button";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { ActionButton } from "@/components/native-ui";
import { PageSection } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RoundAction, WebsiteAction } from "@/components/profile-facts";
import { ProfileRows } from "@/components/profile-rows";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import { RevealView } from "@/components/skeleton";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { alert } from "@/lib/alert";
import { ApiError, apiFetch } from "@/lib/api";
import { type CompanyProfile, companyDescription, fetchCompanyProfile } from "@/lib/company";
import type { SponsorCollection, SponsorCollectionEntry } from "@/lib/diary-sponsors";
import { formatEventTime, useEventTimeZone } from "@/lib/event-time";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { jsonBody } from "@/lib/json-body";
import { type CompanySeed, companySeed, seedCompanies, seedPeople } from "@/lib/profile-seed";
import { resolveScheduleText } from "@/lib/schedule";
import { showFailure } from "@/lib/show-failure";
import { toError } from "@/lib/to-error";
import { useRead } from "@/lib/use-read";
import { useBarTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, MIN_TARGET, motion, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

type State =
  | { status: "loading" }
  | { status: "ready"; profile: CompanyProfile }
  | { status: "missing" }
  | { status: "error"; error: Error };

/** The glass materializes through its own effect: fading an ancestor breaks the material. */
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
  const barTop = useBarTop();
  const barInset = usePageBarInset();
  const side = useSideInsets();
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
        // H55: clear of a side column, where the camera and the system's items stand.
        {
          position: "absolute",
          right: space.lg + side.right + barInset,
          top: barTop,
          zIndex: zIndex.control,
        },
        glass ? null : fade,
      ]}
    >
      <GlassCircle
        glassEffectStyle={{
          style: shown ? "regular" : "none",
          animate: true,
          animationDuration: motion.duration.slow / 1000,
        }}
      >
        <Animated.View style={glass ? fade : null}>
          <PressableFeedback
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy, selected: starred }}
            disabled={busy}
            feedback="opacity"
            focusRadius={radius.full}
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
      </GlassCircle>
    </Animated.View>
  );
}

/** H44, H45, H59. */
export function CompanyProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = Number(id);
  const router = useRouter();
  const { t, language } = useLocale();
  const eventZone = useEventTimeZone();
  const dark = useColorScheme() === "dark";
  const [state, setState] = useState<State>({ status: "loading" });
  const request = useRef(0);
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
      const error = toError(cause);
      setState((existing) => (existing.status === "ready" ? existing : { status: "error", error }));
      return false;
    }
  }, [companyId]);

  // #935.
  const [entry, setEntry] = useState<SponsorCollectionEntry | null>(null);
  // A company in the reader's album with no scan yet: shown grayed out, with no diary controls.
  const [uncollected, setUncollected] = useState(false);
  const [entryBusy, setEntryBusy] = useState(false);
  const readCollection = useCallback(async () => {
    const collection = await apiFetch<SponsorCollection>("/api/me/diary/sponsors");
    return collection.items.find((candidate) => candidate.enterpriseId === companyId);
  }, [companyId]);
  const collectionRead = useRead(readCollection, (item) => {
    setEntry(item?.entry ?? null);
    setUncollected(item !== undefined && item.entry === null);
  });

  async function changeEntry(action: () => Promise<void>) {
    if (entryBusy) return;
    setEntryBusy(true);
    try {
      await action();
    } catch (cause) {
      void haptic("error");
      showFailure(cause, t("diaryActionError"), () => void changeEntry(action));
    } finally {
      setEntryBusy(false);
    }
  }

  function patchEntry(patch: { starred: boolean }) {
    if (!entry) return;
    void changeEntry(async () => {
      const next = await apiFetch<SponsorCollectionEntry>(`/api/me/diary/${entry.id}`, {
        method: "PATCH",
        ...jsonBody(patch),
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
  // H44: an uncollected company keeps the neutral hero. The logo color is computed on device, so
  // the tint fades in once ready.
  const heroLogo =
    header && !uncollected
      ? dark && header.logoNegativeUrl
        ? header.logoNegativeUrl
        : header.logoUrl
      : null;
  const nameColor = useImageHeroForeground(heroLogo, dark);
  const site = profile?.website;
  const description = profile ? companyDescription(profile, language) : null;
  return (
    <GlassBackdrop>
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <DetailBar fallback="/" title={name} />
        <DetailPage
          testID="company-profile"
          title={name}
          barEnd={entry ? 72 : 16}
          backdrop={header ? <ImageBackdrop uri={heroLogo} dark={dark} /> : null}
          hero={header ? <ImageHero uri={heroLogo} dark={dark} testID="company-hero" /> : null}
          barHero={<ImageHero uri={heroLogo} dark={dark} />}
          barAccessory={(shown) =>
            entry ? (
              <BarStar
                shown={shown}
                starred={entry.starred}
                busy={entryBusy}
                label={t(entry.starred ? "diaryUnfavourite" : "diaryFavourite")}
                onPress={() => patchEntry({ starred: !entry.starred })}
              />
            ) : null
          }
          onRefresh={load}
        >
          {collectionRead.error ? (
            <RequestFeedback error={collectionRead.error} onRetry={collectionRead.retry} />
          ) : null}
          {state.status === "missing" ? (
            <ScreenState icon="building.2" title={t("companyNotFound")} />
          ) : !header ? (
            state.status === "error" ? (
              <RequestFeedback error={state.error} onRetry={() => load()} />
            ) : (
              <DetailSkeleton testID="company-profile-skeleton" header />
            )
          ) : (
            <>
              <DetailHeading
                title={header.name}
                color={nameColor}
                art={
                  <Link.AppleZoomTarget>
                    <Logo profile={header} muted={uncollected} size={DETAIL_ART} />
                  </Link.AppleZoomTarget>
                }
                actions={
                  <>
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
                    {site ? <WebsiteAction site={site} /> : null}
                  </>
                }
              >
                {uncollected || entry ? (
                  <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
                    <SymbolView
                      accessible={false}
                      name={entry ? "checkmark" : "qrcode.viewfinder"}
                      size={14}
                      tintColor={nameColor ?? colors.label}
                    />
                    {/* In the name's own colour: secondary grey and the green check sank on
                          light washes (#935). */}
                    <Text
                      style={{
                        ...type.subhead,
                        color: nameColor ?? colors.label,
                        flexShrink: 1,
                      }}
                    >
                      {entry
                        ? t("diaryCompanyCollectedOn", {
                            date: formatEventTime(
                              entry.createdAt,
                              language,
                              { day: "numeric", month: "long" },
                              eventZone,
                            ),
                          })
                        : t("diaryCompanyVisitBooth")}
                    </Text>
                  </View>
                ) : null}
              </DetailHeading>

              {profile ? null : state.status === "error" ? (
                // Keep the header the list gave us; only the rest failed.
                <RequestFeedback
                  error={state.error}
                  message={t("profileRestError")}
                  onRetry={() => load()}
                />
              ) : (
                <DetailSkeleton testID="company-profile-skeleton" />
              )}

              {profile ? (
                <RevealView>
                  {description ? <ExpandableText text={description} /> : null}

                  {profile.representatives.length > 0 ? (
                    <PageSection title={t("companyRepresentatives")}>
                      <ProfileRows
                        items={profile.representatives.map((person) => ({
                          key: String(person.userId),
                          userId: person.userId,
                          name: person.name,
                          uri: person.avatarUrl,
                          href: `/people/${person.userId}`,
                        }))}
                      />
                    </PageSection>
                  ) : null}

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
                      locationI18n: item.locationI18n,
                    }))}
                  />

                  {entry ? (
                    <ActionButton
                      destructive
                      label={t("diaryCompanyRemove")}
                      disabled={entryBusy}
                      onPress={removeEntry}
                    />
                  ) : null}
                </RevealView>
              ) : null}
            </>
          )}
        </DetailPage>
      </View>
    </GlassBackdrop>
  );
}
