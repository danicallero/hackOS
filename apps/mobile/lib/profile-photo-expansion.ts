/*
 * The profile photo's motion (H7, H55): the springs that open and close it, and the display's
 * corners its top takes where it reaches the screen's top.
 */

/** Springs as SwiftUI's `Spring(duration:bounce:)`: response = duration, damping ratio = 1 − bounce. */
function spring(duration: number, bounce: number) {
  const stiffness = ((2 * Math.PI) / duration) ** 2;
  const damping = (4 * Math.PI * (1 - bounce)) / duration;
  return { mass: 1, stiffness, damping } as const;
}
export const PROFILE_PHOTO_OPEN_SPRING = spring(0.38, 0.3);
export const PROFILE_PHOTO_CLOSE_SPRING = spring(0.42, 0.3);
/** A stretch returning, and the viewer's photo landing back on the header. */
export const PROFILE_PHOTO_RELEASE_SPRING = spring(0.42, 0);

/**
 * The display's corner radius, which the open photo's top corners take where it reaches the
 * screen's top. iOS exposes none, so it follows the safe area that each generation has: 39 pt on
 * the first notch (44 pt inset), 47.33 pt on the later ones (47-50 pt), 55 pt on the Dynamic Island
 * (59 pt) and 62 pt on the larger Pro screens (62 pt). Android: square, its corners vary.
 */
export function profileScreenCornerRadius(platform: string, safeAreaTop: number): number {
  "worklet";
  if (platform !== "ios") return 0;
  if (safeAreaTop >= 62) return 62;
  if (safeAreaTop >= 55) return 55;
  if (safeAreaTop >= 47) return 47.33;
  if (safeAreaTop >= 44) return 39;
  return 0;
}
