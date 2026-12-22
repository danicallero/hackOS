"use client";

import { PageLayout } from "@/components/common/page-layout";
import { ProjectsSectionHeader } from "@/components/common/section-navigation";
import { SkeletonCardGrid, SkeletonRegion, SkeletonToolbar } from "@/components/common/skeletons";
import { GALLERY_GRID } from "./gallery-project-card";

/** H18 */
export default function GalleryLoading() {
  return (
    <PageLayout width="workspace">
      <ProjectsSectionHeader />
      <SkeletonRegion>
        <SkeletonToolbar filters={2} />
        <SkeletonCardGrid className={GALLERY_GRID} />
      </SkeletonRegion>
    </PageLayout>
  );
}
