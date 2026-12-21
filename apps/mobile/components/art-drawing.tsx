import { createArtRotation } from "@hackos/shared/art-rotation";
import type { ArtVariants } from "@hackos/shared/lost-art";
import * as SecureStore from "expo-secure-store";
import { useLayoutEffect, useState } from "react";
import Svg, { Path } from "react-native-svg";
import { colors } from "@/theme/colors";

const rotation = createArtRotation(
  (key) => SecureStore.getItem(`art.${key}`),
  (key, value) => SecureStore.setItem(`art.${key}`, value),
);

/** A drawing of the web's empty-state set, its variants taking turns (H55). */
export function ArtDrawing({ kind, variants }: { kind: string; variants: ArtVariants }) {
  const [variant, setVariant] = useState<number | null>(null);
  useLayoutEffect(() => {
    setVariant(rotation.acquire(kind, variants.length));
    return () => rotation.release(kind);
  }, [kind, variants.length]);
  const ink = colors.label as string;
  return (
    <Svg accessible={false} width={176} height={132} viewBox="0 0 120 90" fill="none">
      {(variant === null ? [] : (variants[variant] ?? [])).map((shape) => (
        <Path
          key={`${shape.d}${shape.shift ?? 0}`}
          x={shape.shift}
          y={shape.shift}
          d={shape.d}
          fill={
            shape.fill === "ink"
              ? ink
              : shape.fill === "accent"
                ? (colors.surface as string)
                : "none"
          }
          stroke={shape.width === 0 ? "none" : ink}
          strokeWidth={shape.width ?? 2.8}
          strokeDasharray={shape.dash}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
