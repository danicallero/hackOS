import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { space } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/**
 * A horizontal strip of tiles that runs to both screen edges while its first tile rests on the
 * page's text column (`inside` is the padding the host already adds around the strip).
 */
export function ImageStrip({
  tileWidth,
  gap = space.sm,
  inside = 0,
  children,
}: {
  tileWidth: number;
  gap?: number;
  inside?: number;
  children: ReactNode;
}) {
  const { gutter } = useParticipantLayout("list");
  const edge = gutter + inside;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={tileWidth + gap}
      snapToAlignment="start"
      style={{ marginHorizontal: -edge }}
      contentContainerStyle={{ gap, paddingHorizontal: edge, paddingVertical: space.xs }}
    >
      {children}
    </ScrollView>
  );
}
