import { radius } from "@/theme/tokens";

/*
 * The profile photo pulled open (H7, H55): one progress, `expansion`, runs from the whole
 * photo (1) through the circle (0) to `PROFILE_PHOTO_REST`, where the page's own scroll drives the
 * avatar into the camera cutout (`profile-avatar-collapse.ts`). The last stretch, below 0, gives
 * back the scroll held while the photo was still closing, so the drop never starts from anything
 * but the circle.
 */

/** Elastic distance (pt) of a live pull that commits the photo open: Telegram's own. */
export const PROFILE_PHOTO_PULL_THRESHOLD = 32;
/** Scroll past the true top that closes the photo; above the jitter of a bounce settling. */
export const PROFILE_PHOTO_COLLAPSE_OFFSET = 2;
/** `expansion` with the photo closed and no scroll held back. */
export const PROFILE_PHOTO_REST = -1 / 3;
/** How much the circle grows as the pull nears the threshold. */
const PULL_GROWTH = 0.1;
/** Kept on screen below the photo: the name, its line and the tab bar. */
const RESERVED_BELOW = 220;
/** Margin of a photo too tall to span its pane; it also gets a container's corners. */
const INSET_MARGIN = 16;
/** Below this many avatar sizes, opening the photo would not enlarge it. */
const MIN_ENLARGEMENT = 1.5;
/** Extreme panoramas are cropped to this proportion, either way. */
const MAX_ASPECT = 2;

export type ProfilePhotoFrame = { left: number; top: number; width: number; height: number };

export type ProfilePhotoExpandedFrame = ProfilePhotoFrame & {
  /** The photo reaches the pane's top and sides, under the status bar. */
  bleeds: boolean;
};

export type ProfilePhotoCircle = { centerX: number; centerY: number; size: number };

function clamp01(value: number) {
  "worklet";
  return Math.max(0, Math.min(1, value));
}

function mix(from: number, to: number, progress: number) {
  "worklet";
  return from + (to - from) * progress;
}

/** 0 as the circle, 1 as the whole photo. */
export function profilePhotoShape(expansion: number): number {
  "worklet";
  return clamp01(expansion);
}

/**
 * The scroll the page and the avatar show for a real scroll `offset`. While the photo closes the
 * page waits where the drop would start (`carry`); the rest is released once it is a circle.
 */
export function profilePhotoHeldOffset(offset: number, carry: number, expansion: number): number {
  "worklet";
  const start = Math.max(0, carry);
  if (offset <= start) return offset;
  return start + (offset - start) * clamp01(expansion / PROFILE_PHOTO_REST);
}

/**
 * The open photo in its pane's coordinates, whole and in its own proportions: edge to edge from
 * the very top, or, where that would leave no page below it (landscape, a wide tablet pane, a tall
 * picture), as large as fits under the status bar. Null where opening would not enlarge it.
 */
export function profilePhotoExpandedFrame({
  paneWidth,
  paneHeight,
  side,
  topInset,
  aspect,
  avatarSize,
}: {
  paneWidth: number;
  paneHeight: number;
  /** System side columns the pane runs under. */
  side: { left: number; right: number };
  topInset: number;
  /** Source width over height. */
  aspect: number;
  avatarSize: number;
}): ProfilePhotoExpandedFrame | null {
  const ratio = Math.max(1 / MAX_ASPECT, Math.min(MAX_ASPECT, aspect));
  const available = paneWidth - side.left - side.right;
  if (!(available > 0 && paneHeight > 0 && ratio > 0)) return null;
  const bottom = paneHeight - RESERVED_BELOW;
  if (available / ratio <= bottom) {
    if (available < avatarSize * MIN_ENLARGEMENT) return null;
    return {
      left: side.left,
      top: 0,
      width: available,
      height: available / ratio,
      bleeds: true,
    };
  }
  const width = Math.min(available - 2 * INSET_MARGIN, (bottom - topInset) * ratio);
  const height = width / ratio;
  if (Math.min(width, height) < avatarSize * MIN_ENLARGEMENT) return null;
  return {
    left: side.left + (available - width) / 2,
    top: topInset,
    width,
    height,
    bleeds: false,
  };
}

/** How far the page moves down so the name keeps its gap below the open photo. */
export function profilePhotoPageShift(expanded: ProfilePhotoFrame, circleBottom: number): number {
  return Math.max(0, expanded.top + expanded.height - circleBottom);
}

/** The circle grows slightly with the pull, announcing what the threshold will do. */
export function profilePhotoPullScale(pull: number): number {
  "worklet";
  return 1 + PULL_GROWTH * clamp01(pull / PROFILE_PHOTO_PULL_THRESHOLD);
}

/**
 * The photo between its circle and its open frame. Open and edge to edge it stretches with a
 * further `pull`, so its top stays on the pane's and its bottom on the page. `imageScale` sizes a
 * picture laid out once at the open frame so that it always covers the clip.
 */
export function profilePhotoFrameAt(
  circle: ProfilePhotoCircle,
  expanded: ProfilePhotoExpandedFrame,
  shape: number,
  pull: number,
): ProfilePhotoFrame & { borderRadius: number; imageScale: number } {
  "worklet";
  const t = clamp01(shape);
  const stretch = expanded.bleeds ? 1 + Math.max(0, pull) / expanded.height : 1;
  const openWidth = expanded.width * stretch;
  const openHeight = expanded.height * stretch;
  const openTop = expanded.top + (expanded.bleeds ? 0 : Math.max(0, pull));
  const width = mix(circle.size, openWidth, t);
  const height = mix(circle.size, openHeight, t);
  const centerX = mix(circle.centerX, expanded.left + expanded.width / 2, t);
  const centerY = mix(circle.centerY, openTop + openHeight / 2, t);
  const shorter = Math.min(width, height);
  const openCorner = expanded.bleeds
    ? 0
    : radius.container / Math.min(expanded.width, expanded.height);
  return {
    left: centerX - width / 2,
    top: centerY - height / 2,
    width,
    height,
    borderRadius: shorter * mix(0.5, openCorner, t),
    imageScale: Math.max(width / expanded.width, height / expanded.height),
  };
}

/**
 * Whether the photo should be open after a scroll event. Only a finger still pulling opens it, so
 * a fling that bounces at the top never does; any scroll past the top closes it.
 */
export function profilePhotoShouldExpand(
  open: boolean,
  expandable: boolean,
  touching: boolean,
  offset: number,
  pull: number,
): boolean {
  "worklet";
  if (!expandable) return false;
  if (offset >= PROFILE_PHOTO_COLLAPSE_OFFSET) return false;
  return open || (touching && pull >= PROFILE_PHOTO_PULL_THRESHOLD);
}

/** Elastic resistance for Android, whose scroll views do not move past their top. */
export function profilePhotoRubberBand(distance: number, dimension: number): number {
  "worklet";
  if (distance <= 0 || dimension <= 0) return 0;
  return (1 - 1 / ((distance * 0.55) / dimension + 1)) * dimension;
}
