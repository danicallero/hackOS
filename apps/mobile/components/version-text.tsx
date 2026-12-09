import { type ColorValue, Text, type TextStyle, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { appCommit, appVersion } from "@/lib/app-version";
import { space } from "@/theme";

/** Phosphor's GitCommit, the mark the web uses for a commit. */
const COMMIT =
  "M248,120H183.42a56,56,0,0,0-110.84,0H8a8,8,0,0,0,0,16H72.58a56,56,0,0,0,110.84,0H248a8,8,0,0,0,0-16ZM128,168a40,40,0,1,1,40-40A40,40,0,0,1,128,168Z";

/** Equal fixed sides, so the mark is centred however narrow or wide the parent lays this out. */
const SIDE = 120;

export function VersionText({ color, fontSize }: { color: ColorValue; fontSize: number }) {
  const style: TextStyle = { color, fontSize, fontVariant: ["tabular-nums"] };
  if (!appCommit) return <Text style={[style, { textAlign: "center" }]}>{appVersion}</Text>;
  return (
    <View
      style={{ alignItems: "center", alignSelf: "center", flexDirection: "row", gap: space.sm }}
    >
      <Text numberOfLines={1} style={[style, { textAlign: "right", width: SIDE }]}>
        {appVersion}
      </Text>
      <Svg width={fontSize * 1.2} height={fontSize * 1.2} viewBox="0 0 256 256">
        <Path d={COMMIT} fill={color} />
      </Svg>
      <Text numberOfLines={1} style={[style, { width: SIDE }]}>
        {appCommit}
      </Text>
    </View>
  );
}
