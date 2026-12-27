import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageLayout } from "@/components/common/page-layout";
import { ProjectsSectionHeader } from "@/components/common/section-navigation";
import { LinkButton } from "@/components/ui/link-button";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { INDEXABLE_ROBOTS } from "@/lib/metadata";
import type { NativeProject } from "@/lib/native-projects";
import { projectCoverUrl } from "@/lib/project-assets";
import type { Language } from "@/lib/types";
import { galleryContext } from "./data";
import { GalleryClosed } from "./gallery-closed";
import { GALLERY_GRID, GalleryProjectCard } from "./gallery-project-card";
import { GalleryRefresh } from "./gallery-refresh";
import { GalleryToolbar } from "./gallery-toolbar";

interface GalleryChallenge {
  id: number;
  title: Record<string, string>;
}

/** H18: not open yet is a date, not a permission error. */
function galleryClosedNotice(
  error: ApiError,
  copy: { galleryNotOpen: string; galleryOpensOn: string },
  language: Language,
) {
  const details = error.details as
    | { reason?: string; opensAt?: string | null; timeZone?: string }
    | undefined;
  if (error.status !== 403 || !details?.reason?.startsWith("gallery_")) return null;
  if (details.reason !== "gallery_closed" || !details.opensAt) return copy.galleryNotOpen;
  // Server component: the client-side event-time store is unavailable here.
  const date = formatEventDate(details.opensAt, language, "dateTime", details.timeZone || "UTC");
  return copy.galleryOpensOn.replace("{date}", date);
}

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { copy } = await galleryContext();
  // The API answers 403 unless the gallery audience is public.
  return {
    title: copy.projectGallery,
    alternates: { canonical: "/gallery" },
    robots: INDEXABLE_ROBOTS,
  };
}
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    challengeId?: string;
    page?: string;
    winnersOnly?: string;
  }>;
}) {
  const { copy, language, options, t } = await galleryContext();
  const query = await searchParams;
  let result: { items: NativeProject[]; total: number; page: number; pageSize: number };
  let catalogue: GalleryChallenge[];
  try {
    // H16, H17: every visible challenge, not only those on this page.
    [result, { items: catalogue }] = await Promise.all([
      api.get<typeof result>("/api/public/projects", {
        ...options,
        query: {
          search: query.search,
          challengeId: query.challengeId,
          page: query.page,
          winnersOnly: query.winnersOnly,
        },
      }),
      api.get<{ items: GalleryChallenge[] }>("/api/public/challenges", options),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const closed = galleryClosedNotice(error, copy, language);
    return (
      <PageLayout width="workspace">
        <GalleryRefresh language={language} />
        <ProjectsSectionHeader />
        {closed ? (
          <GalleryClosed title={closed} />
        ) : (
          <LoadFailure title={apiErrorText(error, t, t("apiErrorServer"))} />
        )}
      </PageLayout>
    );
  }
  const illustrated = result.items.some((project) => projectCoverUrl(project.files));
  const filtered = Boolean(query.search || query.challengeId || query.winnersOnly === "true");

  return (
    <PageLayout width="workspace">
      <GalleryRefresh language={language} />
      <ProjectsSectionHeader />
      <GalleryToolbar
        search={query.search ?? ""}
        challengeId={query.challengeId ?? ""}
        winnersOnly={query.winnersOnly === "true"}
        challenges={catalogue.map((challenge) => ({
          id: challenge.id,
          title: textForDisplay(challenge.title, language),
        }))}
      />
      <div className={GALLERY_GRID}>
        {result.items.map((project) => (
          <GalleryProjectCard key={project.id} project={project} illustrated={illustrated} />
        ))}
      </div>
      {result.total > result.pageSize && (
        <nav aria-label={copy.projectGallery} className="flex gap-3">
          {result.page > 1 && (
            <LinkButton
              variant="outline"
              href={{ pathname: "/gallery", query: { ...query, page: result.page - 1 } }}
            >
              {copy.galleryPreviousPage}
            </LinkButton>
          )}
          {result.page * result.pageSize < result.total && (
            <LinkButton
              variant="outline"
              href={{ pathname: "/gallery", query: { ...query, page: result.page + 1 } }}
            >
              {copy.galleryNextPage}
            </LinkButton>
          )}
        </nav>
      )}
      {result.items.length === 0 && (
        <EmptyState
          art={filtered ? "search" : "folder"}
          title={filtered ? copy.noMatchesTitle : copy.noProjectsYet}
        />
      )}
    </PageLayout>
  );
}
