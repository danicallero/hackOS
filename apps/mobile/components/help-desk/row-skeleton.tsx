import { View } from "react-native";
import { SkeletonBar, SkeletonGroup } from "@/components/skeleton";
import { space } from "@/theme";

const LINES = ["72%", "48%"] as const;

/** Placeholder rows in the geometry of `RequestRow` and `HelperRow`: optional thumb, title, meta line. */
export function HelpRowsSkeleton({ rows = 6, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <SkeletonGroup>
      <View>
        {Array.from({ length: rows }, (_, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
            key={index}
            style={{
              alignItems: "center",
              flexDirection: "row",
              gap: space.md,
              minHeight: 64,
              paddingVertical: space.row,
            }}
          >
            {avatar ? <SkeletonBar width={40} height={40} /> : null}
            <View style={{ flex: 1, gap: space.sm }}>
              <SkeletonBar width="86%" />
              {LINES.map((width) => (
                <SkeletonBar key={width} width={width} height={12} />
              ))}
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}
