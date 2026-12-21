import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectRecord, ProjectRecordHeader } from "@/components/projects/project-overview";
import { ProjectRecordActions } from "@/components/projects/project-record-actions";
import { ApiError } from "@/lib/api";
import { INDEXABLE_ROBOTS, SITE_URL } from "@/lib/metadata";
import { projectAssetUrl, projectCoverUrl } from "@/lib/project-assets";
import { shareMetadata } from "@/lib/share-card";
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
    const url = new URL(`/gallery/${project.id}`, SITE_URL).toString();
    const description = project.description ?? undefined;
    const card = await shareMetadata({ kind: "project", id: Number(project.id) });
    // A project screenshot says more than the card; without one the card names the project.
    const images = image
      ? [projectAssetUrl(image.thumbnailUrl ?? image.url)]
      : card.openGraph?.images;
    return {
      title: project.name,
      alternates: { canonical: url },
      description,
      openGraph: { title: project.name, url, description, images },
      twitter: { card: "summary_large_image", title: project.name, description, images },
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
  const { project, copy } = data;
  return (
    <>
      <GalleryRefresh />
      <ProjectRecord
        showQueue={project.isMember === true || project.canInspect === true}
        project={project}
        header={
          <ProjectRecordHeader
            name={project.name}
            image={projectCoverUrl(project.files)}
            back={{ href: "/gallery", label: copy.projectGallery }}
            edition={project.edition?.name}
            primaryAction={
              <ProjectRecordActions
                id={project.id}
                isMember={project.isMember === true || project.canEdit}
                canInspect={project.canInspect === true}
              />
            }
          />
        }
      />
    </>
  );
}
