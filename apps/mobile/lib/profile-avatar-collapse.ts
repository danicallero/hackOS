/*
 * The avatar drawn into the camera cutout as the profile scrolls (#935): from the first point of
 * scroll the circle moves linearly to the cutout's centre and melts, a black
 * neck of two cubic curves joins it to the cutout, and the photo darkens and blurs on its way in.
 */

/** Shortest scroll over which the avatar is drawn into the island. */
const SUCTION_MIN_DISTANCE = 135;
/**
 * The avatar's travel per point of scroll at the shortest scroll. A lower avatar gets a longer scroll at the same pace, so it never outruns the text.
 */
const SUCTION_PACE = 0.77;
/** The circle's radius falls as (1 − p)^0.85. */
const SUCTION_RADIUS_EXPONENT = 0.85;
/** The soft copy: the avatar blurred this much, with 45% black over it. */
export const PROFILE_SUCTION_SOFT_BLUR = 12;
export const PROFILE_SUCTION_SOFT_DIM = 0.45;

function clamp01(value: number) {
  "worklet";
  return Math.max(0, Math.min(1, value));
}

function ramp(value: number, from: number, to: number) {
  "worklet";
  return clamp01((value - from) / (to - from));
}

function smooth(value: number) {
  "worklet";
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function mix(from: number, to: number, progress: number) {
  "worklet";
  return from + (to - from) * progress;
}

export type ProfileCameraCutoutFrame = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type ProfileAvatarFrame = ProfileCameraCutoutFrame;

/** Scroll from the true top over which the avatar at `rest` is drawn into `island`. */
export function profileSuctionDistance(rest: ProfileAvatarFrame, island: ProfileAvatarFrame) {
  const travel = rest.top + rest.height / 2 - (island.top + island.height / 2);
  return Math.max(SUCTION_MIN_DISTANCE, travel / SUCTION_PACE);
}

export type ProfileSuctionPose = {
  /** 0…1: the avatar drawn into the island. */
  suction: number;
  centerX: number;
  centerY: number;
  radius: number;
  /** The overlay's own alpha: in over the first 8 pt of scroll, out as the avatar disappears. */
  alpha: number;
  /** Black over the photo, the island's shade over it, and the blurred copy's alpha. */
  darkening: number;
  islandShade: number;
  softCopy: number;
};

/** The avatar at scroll `offset` past the true top, in the coordinates of `rest` and `island`. */
export function profileSuctionPose(
  offset: number,
  rest: ProfileAvatarFrame,
  island: ProfileAvatarFrame,
  distance: number,
): ProfileSuctionPose {
  "worklet";
  const scroll = Math.max(0, offset);
  const suction = ramp(scroll, 0, distance);
  const restRadius = rest.width / 2;
  return {
    suction,
    centerX: mix(rest.left + restRadius, island.left + island.width / 2, suction),
    centerY: mix(rest.top + rest.height / 2, island.top + island.height / 2, suction),
    radius: restRadius * (1 - suction) ** SUCTION_RADIUS_EXPONENT,
    alpha: smooth(ramp(scroll, 0.5, 8)) * (1 - smooth(ramp(suction, 0.96, 1))),
    darkening: smooth(ramp(suction, 0.35, 0.95)),
    islandShade: smooth(ramp(suction, 0, 0.3)),
    softCopy: smooth(ramp(suction, 0.2, 0.7)),
  };
}

/**
 * The neck between the island and the avatar, in avatar radii: each side runs from a foot
 * `islandSpread` along the island's outline to the avatar's edge `avatarAngle` from its top,
 * with handles `islandHandle` and `avatarHandle` long. The table follows the smooth minimum of the
 * capsule and the circle; there is no neck before the shapes join.
 */
type ProfileSuctionNeck = {
  islandSpread: number;
  avatarAngle: number;
  islandHandle: number;
  avatarHandle: number;
};

/** Rows of suction, islandSpread, avatarAngle, islandHandle, avatarHandle. */
const NECK_TABLE = [
  0,
  0,
  0,
  0,
  0,
  0.298,
  0,
  0,
  0,
  0,
  0.299,
  0.699,
  0.525,
  0.925,
  0.6,
  0.304,
  0.703,
  0.551,
  0.725,
  0.575,
  0.309,
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: a sampled curve value, not a constant.
  0.707,
  0.576,
  0.65,
  0.525,
  0.319,
  0.739,
  0.623,
  0.45,
  0.6,
  0.35,
  0.977,
  0.747,
  0.35,
  0.725,
  0.4,
  1.218,
  0.892,
  0.425,
  0.7,
  0.45,
  1.357,
  1.008,
  0.45,
  0.675,
  0.5,
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: a sampled curve value, not a constant.
  1.442,
  1.134,
  0.425,
  0.65,
  0.55,
  1.511,
  1.274,
  0.4,
  0.625,
  0.6,
  1.683,
  1.434,
  0.425,
  0.675,
  0.65,
  1.844,
  1.627,
  0.5,
  0.775,
  0.7,
  1.994,
  1.877,
  0.575,
  0.95,
  0.75,
  2.076,
  2.16,
  0.825,
  1.225,
  0.8,
  2.117,
  2.478,
  0.975,
  1.1,
  0.85,
  2.173,
  Math.PI,
  1.2,
  1.075,
  1,
  2.173,
  Math.PI,
  1.2,
  1.075,
];
const NECK_COLUMNS = 5;

/**
 * The neck at `suction`, interpolated linearly between the table's rows. A flat table and plain
 * indexing: worklets run on the UI thread, where the helpers that array destructuring compiles
 * to do not exist.
 */
export function profileSuctionNeck(suction: number): ProfileSuctionNeck {
  "worklet";
  const s = clamp01(suction);
  const rows = NECK_TABLE.length / NECK_COLUMNS;
  let upper = rows - 1;
  for (let row = 1; row < rows; row += 1) {
    if (NECK_TABLE[row * NECK_COLUMNS] >= s) {
      upper = row;
      break;
    }
  }
  const hi = upper * NECK_COLUMNS;
  const lo = (upper - 1) * NECK_COLUMNS;
  const t = (s - NECK_TABLE[lo]) / Math.max(0.0001, NECK_TABLE[hi] - NECK_TABLE[lo]);
  return {
    islandSpread: mix(NECK_TABLE[lo + 1], NECK_TABLE[hi + 1], t),
    avatarAngle: mix(NECK_TABLE[lo + 2], NECK_TABLE[hi + 2], t),
    islandHandle: mix(NECK_TABLE[lo + 3], NECK_TABLE[hi + 3], t),
    avatarHandle: mix(NECK_TABLE[lo + 4], NECK_TABLE[hi + 4], t),
  };
}

function n(value: number) {
  "worklet";
  return Math.round(value * 100) / 100;
}

/** A capsule (corner half the shorter side), clockwise from its top edge. */
function capsulePath(rect: ProfileAvatarFrame) {
  "worklet";
  const c = Math.min(rect.width, rect.height) / 2;
  const right = rect.left + rect.width;
  const bottom = rect.top + rect.height;
  const arc = `A ${n(c)} ${n(c)} 0 0 1`;
  return (
    `M ${n(rect.left + c)} ${n(rect.top)} L ${n(right - c)} ${n(rect.top)} ` +
    `${arc} ${n(right)} ${n(rect.top + c)} L ${n(right)} ${n(bottom - c)} ` +
    `${arc} ${n(right - c)} ${n(bottom)} L ${n(rect.left + c)} ${n(bottom)} ` +
    `${arc} ${n(rect.left)} ${n(bottom - c)} L ${n(rect.left)} ${n(rect.top + c)} ` +
    `${arc} ${n(rect.left + c)} ${n(rect.top)} Z`
  );
}

/**
 * The black of the suck-in: the island's capsule and the
 * neck, both clockwise for a non-zero fill, in the same coordinates as `island` and the avatar's
 * centre. The avatar is drawn over it, so the black ends at the photo's edge.
 *
 * Each side leaves its foot along the capsule's outline (its straight bottom, then around its
 * end) and reaches the avatar along its circle, so the neck has no corner at either shape. Once
 * the meeting points would rise above the island's bottom the handles shrink to nothing and the
 * neck flattens, instead of turning inside out.
 */
export function profileSuctionBlackPath(
  island: ProfileAvatarFrame,
  centerX: number,
  centerY: number,
  radius: number,
  suction: number,
): string {
  "worklet";
  const capsule = capsulePath(island);
  const neck = profileSuctionNeck(suction);
  const spread = neck.islandSpread;
  const angle = neck.avatarAngle;
  const islandHandleRatio = neck.islandHandle;
  const avatarHandleRatio = neck.avatarHandle;
  const r = Math.max(0, radius);
  if (spread <= 0 || r <= 0) return capsule;
  const corner = Math.min(island.width, island.height) / 2;
  const midX = island.left + island.width / 2;
  const midY = island.top + island.height / 2;
  const bottom = island.top + island.height;
  const halfStraight = Math.max(0, island.width / 2 - corner);
  const x0 = Math.max(midX - halfStraight, Math.min(midX + halfStraight, centerX));
  const distance = spread * r;
  const depth = Math.min(2, corner * 0.5);
  const foot = (side: number) => {
    const straight = halfStraight - side * (x0 - midX);
    const phi =
      distance <= straight
        ? 0
        : Math.min(Math.PI / 2, (distance - straight) / Math.max(0.0001, corner));
    const x =
      distance <= straight
        ? x0 + side * distance
        : midX + side * (halfStraight + corner * Math.sin(phi));
    const y = distance <= straight ? bottom : midY + corner * Math.cos(phi);
    return {
      x,
      y,
      inX: -side * Math.cos(phi),
      inY: Math.sin(phi),
      insideX: x - side * depth * Math.sin(phi),
      insideY: y - depth * Math.cos(phi),
    };
  };
  const left = foot(-1);
  const right = foot(1);
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const floorY = bottom - 1;
  const meetY = centerY - r * cosA;
  const handleScale = clamp01((meetY - floorY) / 2);
  const attachY = Math.max(floorY, meetY);
  const p2x = centerX - r * sinA;
  const p3x = centerX + r * sinA;
  const islandHandle = islandHandleRatio * r * handleScale;
  const avatarHandle = avatarHandleRatio * r * handleScale;
  return (
    `${capsule} M ${n(left.x)} ${n(left.y)} L ${n(left.insideX)} ${n(left.insideY)} ` +
    `L ${n(right.insideX)} ${n(right.insideY)} L ${n(right.x)} ${n(right.y)} ` +
    `C ${n(right.x + islandHandle * right.inX)} ${n(right.y + islandHandle * right.inY)} ` +
    `${n(p3x - avatarHandle * cosA)} ${n(attachY - avatarHandle * sinA)} ${n(p3x)} ${n(attachY)} ` +
    `L ${n(p2x)} ${n(attachY)} ` +
    `C ${n(p2x + avatarHandle * cosA)} ${n(attachY - avatarHandle * sinA)} ` +
    `${n(left.x + islandHandle * left.inX)} ${n(left.y + islandHandle * left.inY)} ` +
    `${n(left.x)} ${n(left.y)} Z`
  );
}

/*
 * Plain collapse, without a camera cutout to morph into (no iPhone notch/island,
 * no Android hole punch) or under Reduce Motion (#935): the avatar stays in
 * the scroll content. It holds still and shrinks while the name below closes
 * the gap, then rides up and off screen with the content, so it never parks
 * at the top or covers the text.
 */

/**
 * Hardware Dynamic Island, portrait points: 126 x 37.33 on iPhone 14 Pro
 * through 17 (top 11 pt on a 59 pt safe-area inset, 14 pt on a 62 pt inset, so
 * the top is always `safeAreaTop - 48`). The morph target is inset by this
 * much on every side so the shrinking avatar and its black backing hide inside
 * the island and never poke out.
 */
const DYNAMIC_ISLAND_WIDTH = 126;
const DYNAMIC_ISLAND_HEIGHT = 37.33;
/** iPhone 18 generation: a narrower island (measured on the simulator, ~94 x 36.5 pt). */
const NARROW_ISLAND_WIDTH = 94;
const NARROW_ISLAND_HEIGHT = 36.5;
/** Hardware identifiers run one ahead of the marketing name: iPhone 17 is "iPhone18,x", iPhone 18 "iPhone19,x". */
const NARROW_ISLAND_FIRST_HARDWARE_GENERATION = 19;
const NARROW_ISLAND_FIRST_MARKETING_GENERATION = 18;

/**
 * Island size. A device reports "iPhone19,2" and the like; the simulator
 * reports only "arm64", so there the simulator's name ("iPhone 18 Pro", as
 * created) is the one hint to the model. An unknown model gets the narrow size,
 * which hides inside either island; the wide one pokes out of a narrow island.
 */
function dynamicIslandSize(
  modelId: string | null | undefined,
  deviceName?: string | null,
): { width: number; height: number } {
  const hardware = Number(/^iPhone(\d+),/.exec(modelId ?? "")?.[1]);
  const marketing = Number(/\biPhone\s*(\d+)/.exec(deviceName ?? "")?.[1]);
  const wide = Number.isFinite(hardware)
    ? hardware < NARROW_ISLAND_FIRST_HARDWARE_GENERATION
    : marketing < NARROW_ISLAND_FIRST_MARKETING_GENERATION;
  return wide
    ? { width: DYNAMIC_ISLAND_WIDTH, height: DYNAMIC_ISLAND_HEIGHT }
    : { width: NARROW_ISLAND_WIDTH, height: NARROW_ISLAND_HEIGHT };
}

const DYNAMIC_ISLAND_TOP_OFFSET = 48;
const DYNAMIC_ISLAND_INSET = 1;

/** Largest side (dp) of a display-cutout rect still treated as a hole punch or waterdrop. */
const MAX_HOLE_PUNCH_SIZE = 72;
/** A hole punch sits in the top strip; side cutouts (landscape) are ignored. */
const MAX_HOLE_PUNCH_TOP = 96;

/**
 * Pick the narrow, top-edge cutout among the rects reported by Android's
 * DisplayCutout (window coordinates, dp). Wide notches and side cutouts are
 * rejected so they get the plain collapse instead of a misleading morph.
 */
export function pickHolePunchCutout(
  rects: ProfileCameraCutoutFrame[] | null | undefined,
  screenWidth: number,
): ProfileCameraCutoutFrame | null {
  let best: ProfileCameraCutoutFrame | null = null;
  for (const rect of rects ?? []) {
    if (!(rect.width > 0 && rect.height > 0)) continue;
    if (rect.width > MAX_HOLE_PUNCH_SIZE || rect.height > MAX_HOLE_PUNCH_SIZE) continue;
    if (rect.top > MAX_HOLE_PUNCH_TOP || rect.left < 0 || rect.left + rect.width > screenWidth)
      continue;
    if (!best || rect.top < best.top) best = rect;
  }
  if (!best) return null;
  // A hole punch is a circle: morph into the largest circle centered in the
  // measured rect, so a padded or slightly oval report never widens the target.
  const diameter = Math.min(best.width, best.height);
  return {
    left: best.left + (best.width - diameter) / 2,
    top: best.top + (best.height - diameter) / 2,
    width: diameter,
    height: diameter,
  };
}

/**
 * Resolve the camera-area morph target.
 * - iPhone with Dynamic Island: fixed island geometry (UIKit exposes none).
 * - Notched iPhone: merge inside the top-connected cutout, above its lower edge.
 * - Other devices with a hole punch: a circle the size of the real cutout read
 *   from the OS.
 * - Everything else (no cutout, landscape, unknown): `hasCutout: false`,
 *   which callers render as a plain collapse/fade with no morph.
 */
export function resolveProfileCameraTarget({
  cameraCutoutFrame,
  displayCutoutRects,
  height,
  deviceName,
  modelId,
  platform,
  safeAreaTop,
  screenWidth,
}: {
  cameraCutoutFrame?: ProfileCameraCutoutFrame | null;
  /** Hardware identifier, to size the fallback island (the OS reports none before iOS 27.1). */
  modelId?: string | null;
  /** Device name: the simulator's only hint to its model, since its identifier is "arm64". */
  deviceName?: string | null;
  displayCutoutRects?: ProfileCameraCutoutFrame[] | null;
  height: number;
  platform: string;
  safeAreaTop: number;
  screenWidth: number;
}): ProfileAvatarFrame & { hasCutout: boolean } {
  const isLandscape = screenWidth > height;
  if (cameraCutoutFrame) {
    // #935: a lateral foldable island is outside the scrolling content's axis.
    // Keep the avatar in the page instead of pulling it diagonally into the rail.
    const topCutout =
      cameraCutoutFrame.top + cameraCutoutFrame.height <= Math.max(80, safeAreaTop + 12);
    return { ...cameraCutoutFrame, hasCutout: topCutout };
  }

  if (!isLandscape && platform === "ios" && safeAreaTop >= 55) {
    // iOS does not expose a public Dynamic Island frame. Use its published
    // geometry (points, relative to the app window), inset so it stays inside.
    const island = dynamicIslandSize(modelId, deviceName);
    const width = Math.min(island.width, screenWidth - 32) - 2 * DYNAMIC_ISLAND_INSET;
    return {
      left: (screenWidth - width) / 2,
      top: safeAreaTop - DYNAMIC_ISLAND_TOP_OFFSET + DYNAMIC_ISLAND_INSET,
      width,
      height: island.height - 2 * DYNAMIC_ISLAND_INSET,
      hasCutout: true,
    };
  }

  if (!isLandscape && platform === "ios" && safeAreaTop >= 44) {
    // H7: the notch is attached to y=0, not floating below the status bar.
    // A centered 150 x 30 pt target fits inside both notch generations; the
    // safe-area bottom (44/47 pt) extends below the hardware and leaves a gap.
    const width = 150;
    return {
      left: (screenWidth - width) / 2,
      top: 0,
      width,
      height: 30,
      hasCutout: true,
    };
  }

  if (!isLandscape && platform === "android") {
    const punch = pickHolePunchCutout(displayCutoutRects, screenWidth);
    if (punch) return { ...punch, hasCutout: true };
  }

  const compactSize = 40;
  return {
    left: (screenWidth - compactSize) / 2,
    top: safeAreaTop + 6,
    width: compactSize,
    height: compactSize,
    hasCutout: false,
  };
}
