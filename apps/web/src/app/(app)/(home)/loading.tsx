"use client";

import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";

/** H55: only the content under Home's persistent header, and only after 300 ms. */
export default function HomeLoading() {
  return (
    <SkeletonRegion>
      <SkeletonSection>
        <SkeletonRows rows={4} meta />
      </SkeletonSection>
    </SkeletonRegion>
  );
}
