import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { ImageBackdrop, ImageHero, useImageHeroForeground } from "@/components/ambient-hero";
import { Logo } from "@/components/company-logo";
import {
  DETAIL_ART,
  DetailBar,
  DetailHeading,
  DetailPage,
  DetailSkeleton,
} from "@/components/detail-page";
import { ExpandableText } from "@/components/expandable-text";
import { GlassBackdrop } from "@/components/glass-backdrop";
import { PageRow, PageSection } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { WebsiteAction } from "@/components/profile-facts";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/components/useColorScheme";
import { ApiError, apiFetch } from "@/lib/api";
import { NO_PHOTO_TINT } from "@/lib/hero-tint";
import { useLocale } from "@/lib/i18n";
import { seedCompanies } from "@/lib/profile-seed";
import { type ChallengeDetail, fetchChallengeDetail, type GalleryPage } from "@/lib/projects";
import { toError } from "@/lib/to-error";
import { useRead } from "@/lib/use-read";
import { useStreamRefresh } from "@/lib/use-stream-refresh";
import { colors, space, type } from "@/theme";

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
        setChallenge((current) =>
          quiet && JSON.stringify(current) === JSON.stringify(next) ? current : next,
        );
      } catch (cause) {
        setError(toError(cause));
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

/** H45. The gallery answers 403 to anyone it isn't open to (H18). */
function ChallengeDetailBody({
  challenge,
  onOpenProjects,
}: {
  challenge: ChallengeDetail;
  onOpenProjects: () => void;
}) {
  const { t } = useLocale();
  const [hasProjects, setHasProjects] = useState(false);
  const readHasProjects = useCallback(async () => {
    try {
      const page = await apiFetch<GalleryPage>(
        `/api/public/projects?page=1&pageSize=1&search=&challengeId=${challenge.id}`,
      );
      return page.total > 0;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) return false;
      throw cause;
    }
  }, [challenge.id]);
  const projectsRead = useRead(readHasProjects, setHasProjects);
  const company = challenge.company;
  // The company's page opens on its logo and name (H44, #935), from memory only.
  useEffect(() => {
    if (company) seedCompanies([{ id: company.id, name: company.name, logoUrl: company.logoUrl }]);
  }, [company]);
  return (
    <>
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
      {projectsRead.error ? (
        <RequestFeedback error={projectsRead.error} onRetry={projectsRead.retry} />
      ) : null}
      {hasProjects ? (
        <PageSection title={t("challengeProjects")}>
          <PageRow title={t("challengeOpenGallery")} onPress={onOpenProjects} />
        </PageSection>
      ) : null}
    </>
  );
}

export function ChallengeDetailScreen() {
  const { challengeId } = useLocalSearchParams<{ challengeId: string }>();
  const id = Number(challengeId);
  const { t } = useLocale();
  const router = useRouter();
  const { challenge, error, load } = useChallenge(id);
  const dark = useColorScheme() === "dark";
  // H45.
  const logo = challenge ? (challenge.company?.logoUrl ?? null) : undefined;
  const titleColor = useImageHeroForeground(logo, dark, NO_PHOTO_TINT);
  const openProjects = useCallback(
    () => router.push({ pathname: "/projects/gallery", params: { challengeId: String(id) } }),
    [router, id],
  );
  const company = challenge?.company ?? null;
  const site = company?.website;
  return (
    <GlassBackdrop>
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        <DetailBar fallback="/(tabs)/queue" title={challenge?.title} />
        <DetailPage
          testID="challenge-detail"
          title={challenge?.title}
          subtitle={company?.name}
          padded
          backdrop={
            challenge ? <ImageBackdrop uri={logo} dark={dark} fallback={NO_PHOTO_TINT} /> : null
          }
          hero={
            challenge ? (
              <ImageHero uri={logo} dark={dark} fallback={NO_PHOTO_TINT} testID="challenge-hero" />
            ) : null
          }
          barHero={<ImageHero uri={logo} dark={dark} fallback={NO_PHOTO_TINT} />}
          onRefresh={load}
        >
          {challenge ? (
            <DetailHeading
              title={challenge.title}
              color={titleColor}
              art={
                company ? (
                  <Logo profile={company} dark={dark} muted={false} size={DETAIL_ART} />
                ) : undefined
              }
              actions={site ? <WebsiteAction site={site} /> : undefined}
            >
              {company ? (
                <Link href={`/companies/${company.id}`} asChild>
                  <PressableFeedback
                    accessibilityRole="link"
                    accessibilityLabel={company.name}
                    feedback="opacity"
                    hitSlop={{ bottom: space.md, top: space.md }}
                    style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        type.subhead,
                        { color: titleColor ?? colors.washSecondaryLabel, flexShrink: 1 },
                      ]}
                    >
                      {company.name}
                    </Text>
                    <SymbolView
                      accessible={false}
                      name="chevron.right"
                      size={11}
                      tintColor={titleColor ?? colors.washTertiaryLabel}
                    />
                  </PressableFeedback>
                </Link>
              ) : null}
            </DetailHeading>
          ) : null}
          {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
          {challenge ? (
            <ChallengeDetailBody challenge={challenge} onOpenProjects={openProjects} />
          ) : challenge === null ? (
            <ScreenState icon="trophy" title={t("challengeNotFound")} />
          ) : error ? null : (
            <DetailSkeleton testID="challenge-skeleton" header />
          )}
        </DetailPage>
      </View>
    </GlassBackdrop>
  );
}
