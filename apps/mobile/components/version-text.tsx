import { type ColorValue, Text, type TextStyle, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { appCommit, appVersion } from "@/lib/app-version";
import { space } from "@/theme";

/** Phosphor's GitCommit, the mark the web uses for a commit. */
const COMMIT =
  "M248,120H183.42a56,56,0,0,0-110.84,0H8a8,8,0,0,0,0,16H72.58a56,56,0,0,0,110.84,0H248a8,8,0,0,0,0-16ZM128,168a40,40,0,1,1,40-40A40,40,0,0,1,128,168Z";

export function VersionText({ color, fontSize }: { color: ColorValue; fontSize: number }) {
  const style: TextStyle = { color, fontSize, fontVariant: ["tabular-nums"] };
  return (
    <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "center" }}>
      <Text style={style}>{appVersion}</Text>
      {appCommit ? (
        <>
          <View style={{ marginLeft: space.sm, marginRight: space.xs }}>
            <Svg width={fontSize * 1.2} height={fontSize * 1.2} viewBox="0 0 256 256">
              <Path d={COMMIT} fill={color} />
            </Svg>
          </View>
          <Text style={style}>{appCommit}</Text>
        </>
      ) : null}
    </View>
  );
}
