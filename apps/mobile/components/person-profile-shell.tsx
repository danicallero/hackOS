import { useWindowDimensions } from "react-native";
import { PersonHeroPage } from "@/components/person-hero-page";
import { SkeletonGroup, SkeletonSection } from "@/components/skeleton";
import { personSeed } from "@/lib/profile-seed";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/** H22, H55: light enough to be the route's first render, so the push transition starts at once. */
export function PersonProfileShell({
  userId,
  embedded = false,
  topInset = 0,
}: {
  userId: number;
  embedded?: boolean;
  topInset?: number;
}) {
  const seed = personSeed(userId);
  return (
    <PersonHeroPage
      userId={userId}
      identity={
        seed ? { name: seed.displayName, email: seed.email, photoUrl: seed.photoUrl } : null
      }
      embedded={embedded}
      topInset={topInset}
      wholeName={isAccessibilityTextSize(useWindowDimensions().fontScale)}
    >
      <SkeletonGroup>
        <SkeletonSection rows={2} title />
        <SkeletonSection title />
      </SkeletonGroup>
    </PersonHeroPage>
  );
}
