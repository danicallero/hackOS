import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageLayout } from "@/components/common/page-layout";
import { ProjectAmbientProvider } from "@/components/projects/project-ambient";
import { ProjectOverview } from "@/components/projects/project-overview";
import { ProjectRecordActions } from "@/components/projects/project-record-actions";
import { ProjectRecordHero } from "@/components/projects/project-record-hero";
import { ApiError } from "@/lib/api";
import { INDEXABLE_ROBOTS, SITE_URL, SOCIAL_IMAGE_PATH } from "@/lib/metadata";
import { projectAssetUrl } from "@/lib/project-assets";
import { galleryProject } from "../data";
import { GalleryRefresh } from "../gallery-refresh";

export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  try {
    const { project } = await galleryProject((await params).id);
    const image = project.files?.find((file) => file.mimeType.startsWith("image/"));
    return {
      title: project.name,
      alternates: { canonical: new URL(`/gallery/${project.id}`, SITE_URL).toString() },
      description: project.description ?? undefined,
      openGraph: {
        title: project.name,
        url: new URL(`/gallery/${project.id}`, SITE_URL).toString(),
        description: project.description ?? undefined,
        images: [
          image
            ? projectAssetUrl(image.thumbnailUrl ?? image.url)
            : new URL(SOCIAL_IMAGE_PATH, SITE_URL).toString(),
        ],
      },
      robots: INDEXABLE_ROBOTS,
    };
  } catch (error) {
    // Only a project that is closed or missing stays out of the index; a
    // transient failure must not silently de-index a public page.
    if (error instanceof ApiError && [403, 404].includes(error.status)) {
      return { robots: { index: false, follow: false } };
    }
    throw error;
  }
}
export default async function ProjectGalleryPage({ params }: { params: Promise<{ id: string }> }) {
  let data: Awaited<ReturnType<typeof galleryProject>>;
  try {
    data = await galleryProject((await params).id);
  } catch (error) {
    if (error instanceof ApiError && [403, 404].includes(error.status)) notFound();
    throw error;
  }
  const { project, copy, language } = data;
  return (
    <ProjectAmbientProvider>
      <ProjectRecordHero
        name={project.name}
        files={project.files}
        actions={
          <ProjectRecordActions
            id={project.id}
            isMember={project.isMember === true || project.canEdit}
            canInspect={project.canInspect === true}
          />
        }
      />
      <PageLayout className="max-w-6xl">
        <GalleryRefresh />
        {project.edition && (
          <p className="text-muted-foreground -mt-2 text-sm">{project.edition.name}</p>
        )}
        <ProjectOverview
          showQueue={project.isMember === true || project.canInspect === true}
          project={project}
          language={language}
          labels={{
            team: copy.surfaceTeam,
            challenge: copy.challenge,
            challenges: copy.challenges,
            details: copy.projectDetailsTitle,
            pending: copy.pendingInvitesTitle,
            rank: copy.rankLabel,
            noMembers: copy.noMembers,
            noChallenges: copy.noChallenges,
            description: copy.projectDescriptionFieldLabel,
          }}
        />
      </PageLayout>
    </ProjectAmbientProvider>
  );
}
