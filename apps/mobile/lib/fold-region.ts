import { useMemo, useSyncExternalStore } from "react";
import { Dimensions } from "react-native";
import { isIPadAppOnMac } from "@/lib/apple-platform";
import FoldRegion, { type DivisionRegion, type FoldRegionPose } from "@/modules/fold-region";

export type BarEdge = "left" | "right" | null;

/** What the system reports about the foldable's layout: the fold and the edge of its vertical bar. */
export interface Pose {
  region: DivisionRegion | null;
  barEdge: BarEdge;
  occlusion: DivisionRegion | null;
}

export function sameRegion(a: DivisionRegion | null, b: DivisionRegion | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const listeners = new Set<() => void>();
let pose: Pose = { region: null, barEdge: null, occlusion: null };
let revision = 0;
let stopWatching: (() => void) | null = null;

function normalizedPose(next: FoldRegionPose): Pose {
  return {
    region: next.region ?? null,
    barEdge: isIPadAppOnMac() ? null : (next.barEdge ?? null),
    occlusion: next.occlusion ?? null,
  };
}

function publish(value: FoldRegionPose) {
  revision += 1;
  const next = normalizedPose(value);
  if (
    sameRegion(pose.region, next.region) &&
    pose.barEdge === next.barEdge &&
    sameRegion(pose.occlusion, next.occlusion)
  ) {
    return;
  }
  pose = {
    // An unchanged fold keeps its object, so a memo keyed on it does not recompute.
    region: sameRegion(pose.region, next.region) ? pose.region : next.region,
    barEdge: next.barEdge,
    occlusion: sameRegion(pose.occlusion, next.occlusion) ? pose.occlusion : next.occlusion,
  };
  for (const listener of listeners) listener();
}

function readPose() {
  const startedAtRevision = revision;
  void FoldRegion?.getPose?.()
    .then((next) => {
      if (revision === startedAtRevision) publish(next);
    })
    .catch((error) => {
      if (__DEV__) console.warn("FoldRegion could not read the current pose", error);
    });
}

function watch(): () => void {
  const native = FoldRegion?.addListener?.("onChange", publish);
  const resize = Dimensions.addEventListener("change", readPose);
  readPose();
  return () => {
    resize.remove();
    native?.remove();
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) stopWatching = watch();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatching?.();
      stopWatching = null;
    }
  };
}

function snapshot(): Pose {
  return pose;
}

/** The shared pose, refreshed asynchronously on mount, window resize and native pose events. */
export function usePose(): Pose {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The fold, as the pose reports it. */
export function useDivisionRegion(): DivisionRegion | null {
  return usePose().region;
}

/** The edge the system puts its vertical bar on, re-read when the pose or window changes. */
export function useVerticalBarEdge(): BarEdge {
  return usePose().barEdge;
}

/** The system-reported Dynamic Island or camera occlusion, in window points. */
export function useOcclusionRegion(): DivisionRegion | null {
  return usePose().occlusion;
}

/** The crease of a book pose (running top to bottom), in window points; null otherwise. */
export function bookCrease(region: DivisionRegion | null): { x: number; width: number } | null {
  if (!region || region.height <= region.width) return null;
  return { x: region.x, width: region.width };
}

/** The book-pose crease, for screens that put a list and its detail on either page. */
export function useBookCrease(): { x: number; width: number } | null {
  const region = useDivisionRegion();
  return useMemo(() => bookCrease(region), [region]);
}

/**
 * H4: the insets that keep a full-window surface's controls and content on one page of a book
 * pose, instead of straddling the hinge. The page with more room left after the system's side
 * column wins; the leading one when they tie. Without a crease the side insets pass through.
 */
export function bookPageInsets(
  windowWidth: number,
  crease: { x: number; width: number } | null,
  side: { left: number; right: number },
): { left: number; right: number } {
  if (!crease) return side;
  const leftPage = { left: side.left, right: windowWidth - crease.x };
  const rightPage = { left: crease.x + crease.width, right: side.right };
  const room = (page: { left: number; right: number }) => windowWidth - page.left - page.right;
  return room(rightPage) > room(leftPage) ? rightPage : leftPage;
}
