"use client";

import { PageLayout } from "@/components/common/page-layout";
import { SkeletonPageHeader, SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Route-level fallback while a workspace's code loads: the page-title row, a
 * toolbar and list rows, so the real page lands without moving the header or
 * reflowing the canvas. Pages that know their data shape draw their own.
 */
export default function AppLoading() {
  return (
    <PageLayout>
      <SkeletonRegion>
        <SkeletonPageHeader />
        <div className="flex gap-2">
          <Skeleton className="h-control flex-1" />
          <Skeleton className="h-control w-24" />
        </div>
        <SkeletonRows rows={6} meta />
      </SkeletonRegion>
    </PageLayout>
  );
}
