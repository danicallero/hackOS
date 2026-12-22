import { NativeModule, requireOptionalNativeModule } from "expo";

/** Window points. */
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
  getPose(): Promise<FoldRegionPose>;
  barItemFrame(label: string): Promise<DivisionRegion | null>;
}

/** Missing on Android and on a development client built before the module existed. */
export default requireOptionalNativeModule<FoldRegionModule>("FoldRegion");
