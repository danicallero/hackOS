import { createArtRotation } from "@hackos/shared/art-rotation";
import * as SecureStore from "expo-secure-store";
import { useLayoutEffect, useState } from "react";
import { useColorScheme } from "react-native";
import { SvgXml } from "react-native-svg";
import { artColors } from "@/theme/art-colors";

const rotation = createArtRotation(
  (key) => SecureStore.getItem(`art.${key}`),
  (key, value) => SecureStore.setItem(`art.${key}`, value),
);

/** A drawing of the web's empty-state set, its variants taking turns (H55). */
export function ArtDrawing({ kind, variants }: { kind: string; variants: readonly string[] }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const [variant, setVariant] = useState<number | null>(null);
  useLayoutEffect(() => {
    setVariant(rotation.acquire(kind, variants.length));
    return () => rotation.release(kind);
  }, [kind, variants.length]);
  const shapes = (variant === null ? "" : (variants[variant] ?? ""))
    .replaceAll("var(--secondary)", artColors[scheme].accent)
    .replaceAll("var(--background)", artColors[scheme].paper);
  // The canvas is padded because drawings overhang it and native SVG clips.
  return (
    <SvgXml
      accessible={false}
      width={194}
      height={158}
      color={artColors[scheme].ink}
      xml={`<svg viewBox="-6 -12 132 108" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`}
    />
  );
}
