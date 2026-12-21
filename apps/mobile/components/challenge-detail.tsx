import { Link, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { ImageBackdrop, ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { SheetModal } from "@/components/app-sheet";
import { Logo } from "@/components/company-logo";
import { ExpandableText } from "@/components/expandable-text";
import { FloatingBackButton } from "@/components/floating-back-button";
import {
  ScrollBarTitle,
  useBarCentreY,
  useLargeTitleFade,
  useNameReveal,
} from "@/components/floating-title";
import { EntryBackToolbar } from "@/components/header-back-button";
import { FloatingGlassButton } from "@/components/native-ui";
import { PageRow, PageSection } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { apiFetch } from "@/lib/api";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import { useLocale } from "@/lib/i18n";
import { safeBack, transparentDetailHeaderOptions } from "@/lib/navigation";
import { isTransientError } from "@/lib/offline-error";
import { seedCompanies } from "@/lib/profile-seed";
import { type ChallengeDetail, fetchChallengeDetail, type GalleryPage } from "@/lib/projects";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

function useChallenge(id: number) {
  const { language } = useLocale();
  const [challenge, setChallenge] = useState<ChallengeDetail | null | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setError(null);
      try {
        const next = await fetchChallengeDetail(language, id);
        setError(null);
        // A quiet refresh keeps the rendered object when nothing changed.
        setChallenge((current) =>
          quiet && JSON.stringify(current) === JSON.stringify(next) ? current : next,
        );
      } catch (cause) {
        setError(cause as Error);
      }
    },
    [id, language],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useStreamRefresh(() => void load(true), { publicContent: true });
  return { challenge, error, load };
}

/**
 * H45: a challenge's public brief as open sections: what to build, how it is judged, prizes.
 * `showCompany` adds the company row for surfaces whose header does not carry it;
 * `onOpenProjects` adds the gallery row when the gallery is open for this challenge (it
 * answers 403 until then).
 */
export function ChallengeDetailBody({
  challenge,
  showTitle = false,
  titleColor,
  showCompany = false,
  onOpenProjects,
}: {
  challenge: ChallengeDetail;
  showTitle?: boolean;
  titleColor?: string;
  showCompany?: boolean;
  onOpenProjects?: () => void;
}) {
  const { t } = useLocale();
  const dark = useColorScheme() === "dark";
  const [hasProjects, setHasProjects] = useState(false);
  useEffect(() => {
    if (!onOpenProjects) return;
    let live = true;
    void apiFetch<GalleryPage>(
      `/api/public/projects?page=1&pageSize=1&search=&challengeId=${challenge.id}`,
    )
      .then((page) => live && setHasProjects(page.total > 0))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [challenge.id, onOpenProjects]);
  const company = challenge.company;
  // The company's page opens on its logo and name (H44, #935), from memory only.
  useEffect(() => {
    if (company) seedCompanies([{ id: company.id, name: company.name, logoUrl: company.logoUrl }]);
  }, [company]);
  return (
    <>
      {showTitle ? (
        <Text
          accessibilityRole="header"
          style={{
            color: titleColor ?? colors.label,
            fontSize: type.title.fontSize,
            fontWeight: "700",
          }}
        >
          {challenge.title}
        </Text>
      ) : null}
      {showCompany && company ? (
        <PageRow
          href={`/companies/${company.id}`}
          role="link"
          title={company.name}
          subtitle={company.website?.replace(/^https?:\/\//, "").replace(/\/$/, "")}
          leading={<Logo profile={company} dark={dark} muted={false} size={MIN_TARGET} />}
        />
      ) : null}
      {challenge.description ? <ExpandableText text={challenge.description} /> : null}
      {challenge.criteria ? (
        <PageSection title={t("challengeCriteria")}>
          <Text
            selectable
            style={[type.callout, { color: colors.label, paddingVertical: space.sm }]}
          >
            {challenge.criteria}
          </Text>
        </PageSection>
      ) : null}
      {challenge.prizes.length ? (
        <PageSection title={t("challengePrizes")}>
          {challenge.prizes.map((prize) => (
            <Text
              key={prize}
              selectable
              style={[type.body, { color: colors.label, paddingVertical: space.md }]}
            >
              {prize}
            </Text>
          ))}
        </PageSection>
      ) : null}
      {onOpenProjects && hasProjects ? (
        <PageSection title={t("challengeProjects")}>
          <PageRow title={t("challengeOpenGallery")} onPress={onOpenProjects} />
        </PageSection>
      ) : null}
    </>
  );
}

const LOGO = 96;

/** Route `/projects/challenge?challengeId=...`, pushed from a project's challenge rows. */
export function ChallengeDetailScreen() {
  const readable = useParticipantLayout("detail");
  const { challengeId } = useLocalSearchParams<{ challengeId: string }>();
  const id = Number(challengeId);
  const { t } = useLocale();
  const router = useRouter();
  const navigation = useNavigation();
  const { challenge, error, load } = useChallenge(id);
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const [scrolled, setScrolled] = useState(false);
  const {
    progress: titleProgress,
    ref: nameRef,
    update: revealTitle,
  } = useNameReveal(useBarCentreY());
  const nameFade = useLargeTitleFade(titleProgress);
  // Android has no transparent bar that floats over the hero: the screen draws
  // its own back circle, like the company page (H44), and clears the status bar.
  const android = process.env.EXPO_OS === "android";
  const nativeEdge = !android && hasNativeScrollEdge();
  useLayoutEffect(() => {
    // The title is drawn over the hero, so the bar stays transparent and empty.
    navigation.setOptions(
      android
        ? { ...transparentDetailHeaderOptions, headerShown: false }
        : transparentDetailHeaderOptions,
    );
  }, [navigation, android]);
  const dark = useColorScheme() === "dark";
  // H45: the company logo's colors wash the header, blue without a usable logo.
  const logo = challenge ? (challenge.company?.logoUrl ?? null) : undefined;
  const titleColor = useImageHeroForeground(logo, dark, NO_PHOTO_TINT);
  const openProjects = useCallback(
    () => router.push({ pathname: "/projects/gallery", params: { challengeId: String(id) } }),
    [router, id],
  );
  const company = challenge?.company ?? null;
  const site = company?.website;
  const content =
    error && !challenge ? (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16 }}
      >
        <RequestFeedback
          error={error}
          onRetry={isTransientError(error) ? () => void load() : undefined}
        />
      </ScrollView>
    ) : challenge === undefined ? (
      <RequestFeedback loading />
    ) : challenge === null ? (
      <ScreenState notFound icon="trophy" title={t("challengeNotFound")} />
    ) : (
      <>
        <SideBleed reach="window">
          <ImageBackdrop uri={logo} dark={dark} fallback={NO_PHOTO_TINT} />
        </SideBleed>
        <ScrollEdge enabled={nativeEdge} active={scrolled}>
          <Animated.ScrollView
            testID="challenge-detail"
            onScroll={(event) => {
              const offset = event.nativeEvent.contentOffset.y;
              setScrolled(offset > 8);
              revealTitle();
            }}
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{
              flexGrow: 1,
              gap: 24,
              paddingBottom: Math.max(40, insets.bottom + 24),
              paddingLeft: side.left,
              paddingRight: side.right,
              paddingTop: insets.top + 56,
            }}
          >
            <ImageHero uri={logo} dark={dark} fallback={NO_PHOTO_TINT} testID="challenge-hero" />
            <View style={{ gap: space.md, ...readable.content }}>
              <View
                style={{
                  alignItems: "flex-end",
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                {company ? (
                  <Logo profile={company} dark={dark} muted={false} size={LOGO} />
                ) : (
                  <View style={{ height: LOGO }} />
                )}
                {site ? (
                  <PressableFeedback
                    accessibilityRole="link"
                    accessibilityLabel={site.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                    feedback="opacity"
                    onPress={() => void Linking.openURL(site)}
                    style={{
                      alignItems: "center",
                      backgroundColor: colors.surface,
                      borderRadius: radius.full,
                      height: MIN_TARGET,
                      justifyContent: "center",
                      width: MIN_TARGET,
                    }}
                  >
                    <SymbolView
                      accessible={false}
                      name="globe"
                      size={20}
                      tintColor={colors.label}
                    />
                  </PressableFeedback>
                ) : null}
              </View>
              <View style={{ gap: space.xs }}>
                <Animated.Text
                  accessibilityRole="header"
                  selectable
                  ref={nameRef}
                  style={[{ color: titleColor ?? colors.label, ...type.title }, nameFade]}
                >
                  {challenge.title}
                </Animated.Text>
                {company ? (
                  <Link href={`/companies/${company.id}`} asChild>
                    <PressableFeedback
                      accessibilityRole="link"
                      accessibilityLabel={company.name}
                      feedback="opacity"
                      style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          type.subhead,
                          { color: titleColor ?? colors.secondaryLabel, flexShrink: 1 },
                        ]}
                      >
                        {company.name}
                      </Text>
                      <SymbolView
                        accessible={false}
                        name="chevron.right"
                        size={11}
                        tintColor={titleColor ?? colors.tertiaryLabel}
                      />
                    </PressableFeedback>
                  </Link>
                ) : null}
              </View>
            </View>
            <View style={{ gap: 24, ...readable.content }}>
              {error ? (
                <RequestFeedback
                  error={error}
                  onRetry={isTransientError(error) ? () => void load() : undefined}
                />
              ) : null}
              <ChallengeDetailBody challenge={challenge} onOpenProjects={openProjects} />
            </View>
          </Animated.ScrollView>
        </ScrollEdge>
        {scrolled ? (
          <ScrollBarTitle
            nativeEdge={nativeEdge}
            progress={titleProgress}
            title={challenge.title}
            subtitle={company?.name ?? undefined}
            end={16}
            backdrop={<ImageBackdrop uri={logo} dark={dark} fallback={NO_PHOTO_TINT} />}
          />
        ) : null}
      </>
    );
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <EntryBackToolbar fallback="/(tabs)/queue" />
      {content}
      {android ? <FloatingBackButton onPress={() => safeBack(router, "/(tabs)/queue")} /> : null}
    </View>
  );
}

/** The same brief as a sheet over another sheet (a company's card in the diary). */
export function ChallengeSheet({
  challengeId,
  onClose,
}: {
  challengeId: number;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const readable = useParticipantLayout("form");
  const { challenge, error, load } = useChallenge(challengeId);
  return (
    <SheetModal visible animationType="slide" onRequestClose={onClose}>
      <AdaptiveFrame>
        {error && !challenge ? (
          <View style={{ paddingTop: 76 }}>
            <RequestFeedback error={error} onRetry={() => void load()} />
          </View>
        ) : challenge === undefined ? (
          <RequestFeedback loading />
        ) : challenge === null ? (
          <ScreenState notFound icon="trophy" title={t("challengeNotFound")} />
        ) : (
          <ScrollView
            alwaysBounceVertical
            contentContainerStyle={{
              gap: 24,
              paddingVertical: 16,
              ...readable.content,
              paddingBottom: 32,
              paddingTop: 76,
            }}
          >
            {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
            <ChallengeDetailBody challenge={challenge} showTitle showCompany />
          </ScrollView>
        )}
        <FloatingGlassButton
          top={16}
          side="right"
          icon="xmark"
          accessibilityLabel={t("close")}
          onPress={onClose}
        />
      </AdaptiveFrame>
    </SheetModal>
  );
}
