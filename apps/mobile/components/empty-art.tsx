import { createArtRotation } from "@hackos/shared/art-rotation";
import { EMILIA_BOX } from "@hackos/shared/mascot-art";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { ClipPath, Defs, G, parse, Rect, SvgAst, type XmlAST } from "react-native-svg";
import { useInk } from "@/components/form-ink";
import { MascotPart, partMotion } from "@/components/mascot-part";
import { useColorScheme } from "@/components/useColorScheme";
import { BRAND_ARTWORK, type EmptyArtKind } from "@/lib/brand-artwork";
import { artFill } from "@/theme/art-fill";

/** Points per unit of the drawings' canvas. */
const SCALE = 1.28;

const rotation = createArtRotation(
  () => null,
  () => {},
);

/** H55: `fallback` stands in where the deployment has no mascot. */
export function EmptyArt({
  kind,
  onWash,
  fallback = null,
  scale = 1,
}: {
  kind: EmptyArtKind | undefined;
  /** Read from the page's ink unless a page paints its wash without one. */
  onWash?: boolean;
  fallback?: ReactNode;
  /** Below 1 where she stands beside text instead of heading a page. */
  scale?: number;
}) {
  const ink = useInk();
  const drawings = kind && BRAND_ARTWORK?.emptyArt[kind];
  if (!drawings) return fallback;
  // Keyed, so a page that changes kind takes a turn of the new one.
  return (
    <Drawing
      key={kind}
      kind={kind}
      drawings={drawings}
      onWash={onWash ?? ink.scheme === "dark"}
      scale={SCALE * scale}
    />
  );
}

/**
 * H55: a nested `<svg>` that crops part of a drawing. The native renderers ignore its place and leave
 * its view box applied to whatever is drawn after it, so the crop is a clip path here.
 */
function Crop({
  x,
  y,
  width,
  height,
  children,
}: {
  x: string;
  y: string;
  width: string;
  height: string;
  children?: ReactNode;
}) {
  const id = `crop-${useId().replaceAll(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <G>
      <Defs>
        <ClipPath id={id}>
          <Rect x={x} y={y} width={width} height={height} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`}>{children}</G>
    </G>
  );
}

function prepare(node: XmlAST, still: boolean, nested = false): XmlAST {
  if (nested && node.tag === "svg") node.Tag = Crop as XmlAST["Tag"];
  if (!still && partMotion(node.props.class)) node.Tag = MascotPart as XmlAST["Tag"];
  for (const child of node.children)
    if (typeof child === "object") prepare(child as XmlAST, still, true);
  return node;
}

/** Kinds with several drawings take turns. */
function Drawing({
  kind,
  drawings,
  onWash,
  scale,
}: {
  kind: EmptyArtKind;
  drawings: readonly string[];
  onWash: boolean;
  scale: number;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const [variant] = useState(() => rotation.acquire(kind, drawings.length));
  useEffect(() => () => rotation.release(kind), [kind]);
  const fill = artFill[onWash ? "wash" : scheme];
  const markup = drawings[variant % drawings.length]
    .replaceAll("var(--background)", fill.paper)
    .replaceAll("var(--muted)", fill.shade);
  const still = useReducedMotion();
  const ast = useMemo(
    () =>
      parse(
        `<svg viewBox="${EMILIA_BOX.x} ${EMILIA_BOX.y} ${EMILIA_BOX.width} ${EMILIA_BOX.height}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`,
        (root) => prepare(root, still),
      ),
    [markup, still],
  );
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`empty-art-${kind}`}
    >
      <SvgAst
        ast={ast}
        override={{
          color: fill.ink,
          height: EMILIA_BOX.height * scale,
          width: EMILIA_BOX.width * scale,
        }}
      />
    </View>
  );
}
