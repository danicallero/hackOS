import { NativeModule, requireOptionalNativeModule } from "expo";

/** The fold in window points: a thin rectangle across the display. */
export type DivisionRegion = { x: number; y: number; width: number; height: number };

type FoldRegionEvents = {
  onChange: (event: FoldRegionPose) => void;
};

export type FoldRegionPose = {
  region: DivisionRegion | null;
  barEdge: "left" | "right" | null;
  occlusion: DivisionRegion | null;
};

declare class FoldRegionModule extends NativeModule<FoldRegionEvents> {
  /** Reads on the main queue without blocking JavaScript. */
  getPose(): Promise<FoldRegionPose>;
  /** The window frame of the native navigation-bar item with this accessibility label, if on screen. */
  barItemFrame(label: string): Promise<DivisionRegion | null>;
}

/** Missing on Android and on a development client built before the module existed. */
export default requireOptionalNativeModule<FoldRegionModule>("FoldRegion");
