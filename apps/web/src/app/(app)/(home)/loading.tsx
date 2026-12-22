"use client";

import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";

/** H55 */
export default function HomeLoading() {
  return (
    <SkeletonRegion>
      <SkeletonSection>
        <SkeletonRows rows={4} meta />
      </SkeletonSection>
    </SkeletonRegion>
  );
}
