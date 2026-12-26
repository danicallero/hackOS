import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { useApiImage } from "@/components/person-avatar";
import { colors, radius, type } from "@/theme";

function hash(text: string) {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

function hsl(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `${channel(0)}, ${channel(8)}, ${channel(4)}`;
}

function meshOf(seed: string) {
  const base = hash(seed) % 360;
  const [a, b, c] = [base, (base + 50) % 360, (base + 140) % 360].map((hue) => hsl(hue, 0.7, 0.55));
  return [
    `radial-gradient(circle 160px at 90% 20%, rgba(${b}, 0.9) 0%, rgba(${b}, 0) 100%)`,
    `radial-gradient(circle 180px at 10% 90%, rgba(${c}, 0.85) 0%, rgba(${c}, 0) 100%)`,
    `linear-gradient(135deg, rgb(${a}), rgb(${c}))`,
  ].join(", ");
}

/** Below this there is no room for it beside what is drawn over the cover. */
const MIN_INITIAL = 24;

export function ProjectCover({
  name,
  seed = name,
  uri,
  width,
  height = width,
  covered,
}: {
  name: string;
  seed?: string;
  uri: string | null;
  width: number;
  height?: number;
  /** Points at the top and the foot that something else is drawn over: the initial stands between. */
  covered?: { top: number; bottom: number };
}) {
  const photo = useApiImage(uri);
  const free = covered ? height - covered.top - covered.bottom : height;
  const initial = covered ? free * 0.6 : Math.min(width, height) * 0.45;
  return (
    <View
      accessible={false}
      style={{
        backgroundColor: colors.surface,
        borderCurve: "continuous",
        borderRadius: radius.control,
        height,
        overflow: "hidden",
        width,
      }}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: "center",
            experimental_backgroundImage: meshOf(seed),
            justifyContent: "center",
            paddingBottom: covered?.bottom,
            paddingTop: covered?.top,
          },
        ]}
      >
        {initial >= MIN_INITIAL ? (
          <Text
            dynamicTypeRamp="title1"
            maxFontSizeMultiplier={1}
            style={[
              type.title,
              { color: "rgba(255,255,255,0.85)", fontSize: initial, lineHeight: initial * 1.2 },
            ]}
          >
            {name.trim().charAt(0).toUpperCase()}
          </Text>
        ) : null}
      </View>
      {photo.props ? (
        <Image
          {...photo.props}
          contentFit="cover"
          contentPosition="top"
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}
