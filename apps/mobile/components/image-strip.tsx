import type { ReactNode } from "react";
import { ScrollView, useWindowDimensions } from "react-native";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { space } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/**
 * A horizontal strip of tiles that runs to both screen edges while its first tile rests on the
 * page's text column (`inside` is the padding the host already adds around the strip). On a page
 * padded for the side column its scroll view has to bleed too (`useScrollBleed`), or it clips this.
 */
export function ImageStrip({
  tileWidth,
  gap = space.sm,
  inside = 0,
  edge: ownEdge,
  children,
}: {
  tileWidth: number;
  gap?: number;
  inside?: number;
  /** The padding of a pane, which is narrower than the window the strip measures itself by. */
  edge?: number;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const { content, gutter } = useParticipantLayout("list");
  const side = useSideInsets();
  const room = width - side.left - side.right;
  const edge = (room - Math.min(room, content.maxWidth)) / 2 + gutter + inside;
  const left = ownEdge ?? edge + side.left;
  const right = ownEdge ?? edge + side.right;
  return (
    <ScrollView
      testID="strip"
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={tileWidth + gap}
      snapToAlignment="start"
      style={{ marginLeft: -left, marginRight: -right }}
      contentContainerStyle={{
        gap,
        paddingLeft: left,
        paddingRight: right,
        paddingVertical: space.xs,
      }}
    >
      {children}
    </ScrollView>
  );
}
